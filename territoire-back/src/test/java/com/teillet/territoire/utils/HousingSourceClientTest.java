package com.teillet.territoire.utils;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.utils.HousingSourceClient.Endpoints;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.*;

/** Les trois services, joués par un serveur local. */
class HousingSourceClientTest {
	private static final Set<String> COMMUNES = Set.of("91326");

	@TempDir
	private Path directory;
	private final List<String> requests = Collections.synchronizedList(new ArrayList<>());
	private final List<Long> sizes = new ArrayList<>();
	private Path file;
	private HttpServer server;
	private String base;
	private HousingSourceClient client;

	private interface Handler {
		void handle(HttpExchange exchange, int call) throws IOException;
	}

	@BeforeEach
	void setUp() throws IOException {
		file = directory.resolve("source");
		server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
		base = "http://127.0.0.1:" + server.getAddress().getPort();
		// Le 31 décembre à 23 h 30 UTC, c'est déjà janvier à Paris
		client = new HousingSourceClient(Clock.fixed(Instant.parse("2026-12-31T23:30:00Z"), ZoneOffset.UTC),
				new Endpoints(base + "/ign", base + "/arcep/", base + "/enedis", Pattern.compile(Pattern.quote(base) + "/")), Duration.ZERO);
		server.start();
	}

	@AfterEach
	void tearDown() {
		server.stop(0);
	}

	@Test
	void ignPagesAreJoined() throws Exception {
		on("/ign", (exchange, call) -> reply(exchange, 200, "{\"features\":[{\"n\":" + call + "}],\"numberMatched\":" + (HousingSourceClient.IGN_PAGE + 1) + "}"));

		assertEquals("2027-01", client.download(HousingSourceType.IGN, COMMUNES, "1,2,3,4", file, sizes::add));

		assertEquals(2, Files.readString(file).split("numberMatched").length - 1);
		assertTrue(requests.get(0).contains("BBOX=1,2,3,4,EPSG:2154") && requests.get(0).endsWith("STARTINDEX=0"), requests::toString);
		assertTrue(requests.get(1).endsWith("STARTINDEX=5000"), requests::toString);
		assertEquals(1, sizes.size());
		assertEquals(Optional.empty(), client.latestVintage(HousingSourceType.IGN, COMMUNES));
	}

	@Test
	void enedisPagesAreFollowedWithTheirTotal() throws Exception {
		on("/enedis", (exchange, call) -> reply(exchange, 200, call == 1
				? "{\"total\":2,\"next\":\"http://ailleurs.test/lines?size=1&after=12%2C34&x=1\",\"results\":[{\"annee\":\"2025\"}]}"
				: "{\"results\":[{\"annee\":\"2019\"}]}"));

		assertEquals("2025", client.download(HousingSourceType.ENEDIS, COMMUNES, null, file, sizes::add));

		assertEquals("{\"total\":2,\"results\":[{\"annee\":\"2025\"}]}{\"total\":2,\"results\":[{\"annee\":\"2019\"}]}", Files.readString(file));
		assertTrue(requests.get(1).startsWith("/enedis?code_commune_in=91326") && requests.get(1).endsWith("&after=12%2C34"),
				() -> "toujours la même adresse : " + requests);
		assertEquals(Optional.of("2025"), lastYear("2025"));
		assertEquals(Optional.empty(), lastYear("?"));
	}

	private Optional<String> lastYear(String year) throws Exception {
		server.removeContext("/enedis");
		on("/enedis", (exchange, call) -> reply(exchange, 200, "{\"results\":[{\"annee\":\"" + year + "\"}]}"));
		return client.latestVintage(HousingSourceType.ENEDIS, COMMUNES);
	}

	@Test
	void arcepGivesItsQuarterThroughTheRedirection() throws Exception {
		on("/arcep/base_imb_91.csv.gz", (exchange, call) -> redirect(exchange, base + "/fichiers/2026_T3/departement/base_imb_91.csv.gz"));
		on("/fichiers", (exchange, call) -> reply(exchange, 200, "contenu"));

		assertEquals(Optional.of("2026-T3"), client.latestVintage(HousingSourceType.ARCEP, COMMUNES));
		assertEquals("2026-T3", client.download(HousingSourceType.ARCEP, COMMUNES, null, file, sizes::add));

		assertEquals("contenu", Files.readString(file));
		assertEquals(List.of(7L), sizes);
	}

	@Test
	void anUnknownRedirectionIsNotFollowed() {
		for (String location : List.of("http://169.254.169.254/2026_T3/x", base + "/sans-trimestre")) {
			on("/arcep/base_imb_91.csv.gz", (exchange, call) -> redirect(exchange, location));
			assertTrue(failure(HousingSourceType.ARCEP).contains("changé l'adresse"));
			server.removeContext("/arcep/base_imb_91.csv.gz");
		}
		Pattern files = Endpoints.PUBLIC.arcepFiles();
		assertTrue(files.matcher("https://arcep.s3.rbx.io.cloud.ovh.net/fixe/2026_T3/a.gz").lookingAt());
		for (String wrong : List.of("http://data.arcep.fr/a", "https://data.arcep.fr.autre.test/a", "https://autre.test/arcep.s3.x.cloud.ovh.net/")) {
			assertFalse(files.matcher(wrong).lookingAt(), wrong);
		}
		assertEquals(2, requests.size());
	}

	@Test
	void communesOfSeveralDepartmentsAreRefusedByArcep() {
		assertTrue(assertThrows(IOException.class, () -> client.latestVintage(HousingSourceType.ARCEP, Set.of("91326", "94054")))
				.getMessage().contains("par département"));
		assertThrows(IllegalArgumentException.class, () -> client.download(HousingSourceType.BDNB, COMMUNES, null, file, sizes::add));
	}

	@Test
	void aPassingFailureIsRetriedAndARefusalIsNot() throws Exception {
		on("/ign", (exchange, call) -> {
			switch (call) {
				case 1 -> reply(exchange, 503, "panne");
				// Annonce plus qu'il n'envoie : connexion coupée
				case 2 -> {
					exchange.sendResponseHeaders(200, 100);
					exchange.getResponseBody().write('{');
					exchange.close();
				}
				default -> reply(exchange, 200, "{\"features\":[{}],\"numberMatched\":1}");
			}
		});
		client.download(HousingSourceType.IGN, COMMUNES, "1,2,3,4", file, sizes::add);
		assertEquals("{\"features\":[{}],\"numberMatched\":1}", Files.readString(file), "rien des essais manqués");
		assertEquals(3, requests.size());

		requests.clear();
		on("/enedis", (exchange, call) -> reply(exchange, 404, ""));
		assertTrue(failure(HousingSourceType.ENEDIS).contains("réponse 404"));
		assertEquals(1, requests.size());
	}

	@Test
	void unusableAnswersAreExplained() {
		String[] answers = {"<html>", "{\"features\":[]}", "{\"features\":[],\"numberMatched\":0}"};
		on("/ign", (exchange, call) -> reply(exchange, 200, answers[call - 1]));
		assertTrue(failure(HousingSourceType.IGN).contains("illisible"));
		assertTrue(failure(HousingSourceType.IGN).contains("inattendue"));
		assertTrue(failure(HousingSourceType.IGN).contains("Aucune donnée"));
		on("/enedis", (exchange, call) -> reply(exchange, 200, "{\"total\":1,\"results\":[]}"));
		assertTrue(failure(HousingSourceType.ENEDIS).contains("aucune adresse"));
	}

	@Test
	void anInterruptedDownloadStopsAtOnce() throws Exception {
		CountDownLatch asked = new CountDownLatch(1);
		CountDownLatch end = new CountDownLatch(1);
		server.createContext("/ign", exchange -> {
			asked.countDown();
			try {
				end.await();
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
			}
			exchange.close();
		});
		AtomicReference<Throwable> error = new AtomicReference<>();
		Thread download = Thread.ofVirtual().start(() -> {
			try {
				client.download(HousingSourceType.IGN, COMMUNES, "1,2,3,4", file, sizes::add);
			} catch (Exception e) {
				error.set(e);
			}
		});
		assertTrue(asked.await(10, TimeUnit.SECONDS));
		download.interrupt();
		assertTrue(download.join(Duration.ofSeconds(10)));
		end.countDown();
		assertInstanceOf(InterruptedException.class, error.get());
	}

	private String failure(HousingSourceType source) {
		return assertThrows(IOException.class, () -> client.download(source, COMMUNES, "1,2,3,4", file, sizes::add)).getMessage();
	}

	private void on(String path, Handler handler) {
		int[] calls = {0};
		server.createContext(path, exchange -> {
			requests.add(exchange.getRequestURI().toString());
			handler.handle(exchange, ++calls[0]);
		});
	}

	private static void redirect(HttpExchange exchange, String location) throws IOException {
		exchange.getResponseHeaders().add("Location", location);
		exchange.sendResponseHeaders(302, -1);
		exchange.close();
	}

	private static void reply(HttpExchange exchange, int status, String body) throws IOException {
		byte[] content = body.getBytes(StandardCharsets.UTF_8);
		exchange.sendResponseHeaders(status, content.length == 0 ? -1 : content.length);
		exchange.getResponseBody().write(content);
		exchange.close();
	}
}
