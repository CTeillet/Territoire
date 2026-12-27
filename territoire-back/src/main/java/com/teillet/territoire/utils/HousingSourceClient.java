package com.teillet.territoire.utils;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.service.IHousingSourceClient;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpResponse.BodyHandler;
import java.net.http.HttpResponse.BodyHandlers;
import java.net.http.HttpResponse.BodySubscribers;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.Clock;
import java.time.Duration;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.LongConsumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Les adresses sont fixées ici : ni l'utilisateur ni une réponse ne peuvent en faire demander une autre. Seuls les codes
 * des communes, ou leur emprise, sont transmis.
 */
@Slf4j
@Component
public class HousingSourceClient implements IHousingSourceClient {
	static final int IGN_PAGE = 5000;
	private static final int ENEDIS_PAGE = 10_000;
	private static final int MAX_ATTEMPTS = 3;
	private static final int MAX_PAGES = 200;
	private static final long MAX_PAGE_BYTES = 32L * 1024 * 1024;
	private static final long MAX_ARCEP_BYTES = 200L * 1024 * 1024;
	private static final Duration PAGE_TIMEOUT = Duration.ofMinutes(1);
	private static final Duration FILE_TIMEOUT = Duration.ofMinutes(10);
	/** Trimestre dans l'adresse du fichier de l'Arcep : « …/2026_T3/departement/… ». */
	private static final Pattern QUARTER = Pattern.compile("/(\\d{4})_(T[1-4])/");
	/** Où reprendre, dans l'adresse de la page suivante d'Enedis : seul élément repris de cette adresse. */
	private static final Pattern AFTER = Pattern.compile("[?&]after=([\\w%,.-]+)");
	private static final Pattern YEAR = Pattern.compile("\\d{4}");
	private static final JsonMapper MAPPER = JsonMapper.builder().build();

	/** @param arcepFiles début des adresses où l'Arcep peut renvoyer, en expression régulière */
	record Endpoints(String ign, String arcep, String enedis, Pattern arcepFiles) {
		static final Endpoints PUBLIC = new Endpoints("https://data.geopf.fr/wfs/ows",
				"https://data.arcep.fr/fixe/maconnexioninternet/base_imb/last/departement/",
				"https://opendata.enedis.fr/data-fair/api/v1/datasets/consommation-annuelle-residentielle-par-adresse/lines",
				Pattern.compile("https://(data\\.arcep\\.fr|arcep\\.s3\\.[a-z0-9.-]+\\.cloud\\.ovh\\.net)/"));
	}

	private final Clock clock;
	private final Endpoints endpoints;
	private final Duration retryDelay;
	/** Sans suivre les redirections : celle de l'Arcep est vérifiée. */
	private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).followRedirects(HttpClient.Redirect.NEVER).build();

	@Autowired
	public HousingSourceClient(Clock clock) {
		this(clock, Endpoints.PUBLIC, Duration.ofSeconds(2));
	}

	HousingSourceClient(Clock clock, Endpoints endpoints, Duration retryDelay) {
		this.clock = clock;
		this.endpoints = endpoints;
		this.retryDelay = retryDelay;
	}

	@Override
	public String download(HousingSourceType source, Set<String> communes, String extent, Path file, LongConsumer size)
			throws IOException, InterruptedException {
		return switch (source) {
			case IGN -> downloadIgn(extent, file, size);
			case ARCEP -> downloadArcep(communes, file, size);
			case ENEDIS -> downloadEnedis(communes, file, size);
			case BDNB -> throw new IllegalArgumentException("La BDNB s'envoie depuis votre ordinateur");
		};
	}

	@Override
	public Optional<String> latestVintage(HousingSourceType source, Set<String> communes) throws IOException, InterruptedException {
		return switch (source) {
			case ARCEP -> Optional.of(quarter(findArcep(communes)));
			case ENEDIS -> {
				JsonNode rows = json(source, enedis(communes, "&size=1&sort=-annee&select=annee")).path("results");
				String year = rows.path(0).path("annee").asString("");
				yield YEAR.matcher(year).matches() ? Optional.of(year) : Optional.empty();
			}
			case BDNB, IGN -> Optional.empty();
		};
	}

	/** Pages de 5 000 bâtiments à la suite. Les données changent en continu : le millésime est le mois du téléchargement. */
	private String downloadIgn(String extent, Path file, LongConsumer size) throws IOException, InterruptedException {
		String query = endpoints.ign() + "?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json"
				+ "&SORTBY=cleabs&PROPERTYNAME=cleabs,nombre_de_logements,appariement_fichiers_fonciers&BBOX=" + extent + ",EPSG:2154&COUNT=" + IGN_PAGE
				+ "&STARTINDEX=";
		long total = Long.MAX_VALUE;
		for (long start = 0; start < total; start += IGN_PAGE) {
			byte[] content = page(HousingSourceType.IGN, start / IGN_PAGE, query + start);
			JsonNode page = parse(HousingSourceType.IGN, content);
			total = total(HousingSourceType.IGN, page, "numberMatched");
			append(file, content);
			if (start == 0) {
				size.accept(estimate(content.length, page.path("features").size(), total));
			}
		}
		return YearMonth.now(clock.withZone(ZoneId.of("Europe/Paris"))).toString();
	}

	/** Pages liées entre elles. Seule la première donne le total : il est reporté sur les autres, pour contrôler le fichier. */
	private String downloadEnedis(Set<String> communes, Path file, LongConsumer size) throws IOException, InterruptedException {
		String latest = "";
		String after = "";
		long total = -1;
		for (int index = 0; after != null; index++) {
			byte[] received = page(HousingSourceType.ENEDIS, index,
					enedis(communes, "&size=" + ENEDIS_PAGE + "&select=annee,adresse,nombre_de_logements,code_commune" + after));
			JsonNode page = parse(HousingSourceType.ENEDIS, received);
			if (index == 0) {
				total = total(HousingSourceType.ENEDIS, page, "total");
				size.accept(estimate(received.length, page.path("results").size(), total));
			}
			for (JsonNode row : page.path("results")) {
				String year = row.path("annee").asString("");
				latest = YEAR.matcher(year).matches() && year.compareTo(latest) > 0 ? year : latest;
			}
			ObjectNode content = MAPPER.createObjectNode().put("total", total);
			content.set("results", page.path("results"));
			append(file, MAPPER.writeValueAsBytes(content));
			Matcher next = AFTER.matcher(page.path("next").asString(""));
			after = next.find() ? "&after=" + next.group(1) : null;
		}
		if (latest.isEmpty()) {
			throw new IOException("Enedis n'a aucune adresse pour ces communes");
		}
		return latest;
	}

	private String downloadArcep(Set<String> communes, Path file, LongConsumer size) throws IOException, InterruptedException {
		URI address = findArcep(communes);
		send(HousingSourceType.ARCEP, address, FILE_TIMEOUT, info -> {
			if (info.statusCode() != 200) {
				return BodySubscribers.replacing(file);
			}
			info.headers().firstValueAsLong("Content-Length").ifPresent(size);
			return BodyHandlers.limiting(BodyHandlers.ofFile(file, StandardOpenOption.CREATE, StandardOpenOption.WRITE, StandardOpenOption.TRUNCATE_EXISTING),
					MAX_ARCEP_BYTES).apply(info);
		}, 200);
		return quarter(address);
	}

	/** Adresse du dernier fichier : « last » y renvoie, et elle seule dit de quel trimestre il s'agit. */
	private URI findArcep(Set<String> communes) throws IOException, InterruptedException {
		Set<String> departments = communes.stream().map(code -> code.substring(0, 2)).collect(Collectors.toSet());
		if (departments.size() != 1) {
			throw new IOException("L'Arcep publie un fichier par département, et vos communes sont dans plusieurs : envoyez-en un vous-même");
		}
		URI last = URI.create(endpoints.arcep() + "base_imb_" + departments.iterator().next() + ".csv.gz");
		HttpResponse<Void> response = send(HousingSourceType.ARCEP, last, PAGE_TIMEOUT, BodyHandlers.discarding(), 302);
		String location = response.headers().firstValue("Location").orElse("");
		if (!endpoints.arcepFiles().matcher(location).lookingAt() || !QUARTER.matcher(location).find()) {
			log.warn("Redirection inattendue de l'Arcep : {}", location);
			throw new IOException("L'Arcep a changé l'adresse de ses fichiers : téléchargez-le puis envoyez-le vous-même");
		}
		return URI.create(location);
	}

	private static String quarter(URI address) {
		Matcher matcher = QUARTER.matcher(address.getPath());
		if (!matcher.find()) {
			throw new IllegalArgumentException("Trimestre absent de l'adresse");
		}
		return matcher.group(1) + "-" + matcher.group(2);
	}

	private String enedis(Set<String> communes, String parameters) {
		return endpoints.enedis() + "?code_commune_in=" + String.join(",", communes) + parameters;
	}

	private byte[] page(HousingSourceType source, long index, String address) throws IOException, InterruptedException {
		if (index >= MAX_PAGES) {
			throw new IOException("La réponse (" + source.getLabel() + ") est bien plus longue que prévu : téléchargement arrêté");
		}
		return send(source, URI.create(address), PAGE_TIMEOUT, BodyHandlers.limiting(BodyHandlers.ofByteArray(), MAX_PAGE_BYTES), 200).body();
	}

	private JsonNode json(HousingSourceType source, String address) throws IOException, InterruptedException {
		return parse(source, page(source, 0, address));
	}

	private static JsonNode parse(HousingSourceType source, byte[] content) throws IOException {
		try {
			return MAPPER.readTree(content);
		} catch (JacksonException e) {
			throw new IOException("Réponse illisible (" + source.getLabel() + ")", e);
		}
	}

	private static long total(HousingSourceType source, JsonNode page, String field) throws IOException {
		JsonNode total = page.path(field);
		if (!total.isIntegralNumber()) {
			throw new IOException("Réponse inattendue (" + source.getLabel() + ") : le nombre de lignes manque");
		}
		if (total.longValue() == 0) {
			throw new IOException("Aucune donnée pour ces communes (" + source.getLabel() + ")");
		}
		return total.longValue();
	}

	/** Taille du fichier entier, d'après sa première page. */
	private static long estimate(long bytes, long rows, long total) {
		return rows == 0 ? bytes : bytes * total / rows;
	}

	private static void append(Path file, byte[] content) throws IOException {
		Files.write(file, content, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
	}

	/** Réessaie après une coupure ou une panne du service. Le délai couvre aussi la lecture de la réponse. */
	private <T> HttpResponse<T> send(HousingSourceType source, URI address, Duration timeout, BodyHandler<T> handler, int expected)
			throws IOException, InterruptedException {
		HttpRequest request = HttpRequest.newBuilder(address).timeout(timeout).build();
		for (int attempt = 1; ; attempt++) {
			String problem;
			Exception cause = null;
			boolean refused = false;
			CompletableFuture<HttpResponse<T>> call = http.sendAsync(request, handler);
			try {
				HttpResponse<T> response = call.get(timeout.toMillis(), TimeUnit.MILLISECONDS);
				if (response.statusCode() == expected) {
					return response;
				}
				problem = "réponse " + response.statusCode();
				refused = response.statusCode() < 500 && response.statusCode() != 429;
			} catch (ExecutionException e) {
				problem = "connexion impossible ou coupée";
				cause = e;
			} catch (TimeoutException e) {
				problem = "pas de réponse à temps";
				cause = e;
			} finally {
				// Sans effet sur une réponse reçue ; arrête la requête si le téléchargement est abandonné
				call.cancel(true);
			}
			log.warn("{} : {} (essai {} sur {})", source.getLabel(), problem, attempt, MAX_ATTEMPTS, cause);
			if (refused || attempt == MAX_ATTEMPTS) {
				throw new IOException("Le service (" + source.getLabel() + ") ne répond pas comme prévu : " + problem
						+ ". Réessayez plus tard, ou envoyez le fichier vous-même", cause);
			}
			Thread.sleep(retryDelay.multipliedBy(attempt));
		}
	}
}
