package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.HousingBalanceDto;
import com.teillet.territoire.dto.HousingBalanceDto.CommuneBalanceDto;
import com.teillet.territoire.dto.HousingBalanceDto.TallyDto;
import com.teillet.territoire.dto.HousingBalanceDto.TerritoryBalanceDto;
import com.teillet.territoire.dto.HousingBalanceExportDto;
import com.teillet.territoire.dto.HousingBalanceExportDto.RankingDto;
import com.teillet.territoire.dto.HousingGroupDto;
import com.teillet.territoire.dto.HousingGroupDto.GroupTerritoryDto;
import com.teillet.territoire.dto.TerritoryHousingDto;
import com.teillet.territoire.enums.HousingBalanceItem;
import com.teillet.territoire.enums.HousingStatus;
import com.teillet.territoire.enums.TerritoryType;
import org.apache.poi.ss.SpreadsheetVersion;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellStyle;
import org.apache.poi.ss.usermodel.FillPatternType;
import org.apache.poi.ss.usermodel.Font;
import org.apache.poi.ss.usermodel.IndexedColors;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.util.CellRangeAddress;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import static com.teillet.territoire.enums.HousingBalanceItem.*;

/**
 * Classeur du bilan des logements : synthèse, communes, territoires, simulation et bâtiments à traiter. La simulation est
 * en formules : changer l'objectif dans le classeur la recalcule.
 */
final class HousingBalanceExcel {
	/** Bâtiment à traiter. */
	record Pending(HousingBalanceItem item, String commune, int housing, HousingGroupDto group) {
	}

	private static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm", Locale.FRANCE).withZone(ZoneId.of("Europe/Paris"));
	/** Dans l'ordre de la synthèse ; ceux-ci se partagent chaque logement une seule fois. */
	private static final Map<HousingBalanceItem, String> SHARES = new TreeMap<>(Map.of(ASSIGNED, "Attribués aux territoires", TO_DISTRIBUTE, "À répartir",
			OVERFLOW, "Débords à vérifier", BUSINESS, "Zones d'activités", OUTSIDE, "Hors territoire", EXCLUDED, "Exclus à la main"));
	private static final int CHARACTER = 256;

	private final XSSFWorkbook workbook = new XSSFWorkbook();
	private final CellStyle title = workbook.createCellStyle();
	private final CellStyle header = workbook.createCellStyle();
	private final Font bold = font();
	private final CellStyle integer = workbook.createCellStyle();
	private final CellStyle percent = workbook.createCellStyle();
	private final CellStyle input = workbook.createCellStyle();

	private final HousingBalanceDto balance;
	private final HousingBalanceExportDto request;
	private final List<CommuneBalanceDto> communes;
	private final List<Pending> pending;

	private HousingBalanceExcel(HousingBalanceDto balance, HousingBalanceExportDto request, List<Pending> pending) {
		this.balance = balance;
		this.request = request;
		this.pending = pending;
		communes = balance.communes().stream().filter(commune -> request.commune().isEmpty() || commune.name().equals(request.commune())).toList();
		Font large = font();
		large.setFontHeightInPoints((short) 14);
		title.setFont(large);
		header.setFont(bold);
		header.setWrapText(true);
		header.setFillForegroundColor(IndexedColors.GREY_25_PERCENT.getIndex());
		header.setFillPattern(FillPatternType.SOLID_FOREGROUND);
		integer.setDataFormat(workbook.createDataFormat().getFormat("#,##0"));
		percent.setDataFormat(workbook.createDataFormat().getFormat("0.0%"));
		input.cloneStyleFrom(integer);
		input.setFillForegroundColor(IndexedColors.LIGHT_YELLOW.getIndex());
		input.setFillPattern(FillPatternType.SOLID_FOREGROUND);
	}

	static byte[] write(HousingBalanceDto balance, HousingBalanceExportDto request, List<Pending> pending) {
		HousingBalanceExcel excel = new HousingBalanceExcel(balance, request, pending);
		try (XSSFWorkbook workbook = excel.workbook; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
			excel.summary();
			excel.communes();
			excel.territories();
			excel.simulation();
			excel.pending();
			workbook.getCreationHelper().createFormulaEvaluator().evaluateAll();
			workbook.write(output);
			return output.toByteArray();
		} catch (IOException e) {
			throw new UncheckedIOException(e);
		}
	}

	private Font font() {
		Font font = workbook.createFont();
		font.setBold(true);
		return font;
	}

	private void summary() {
		Sheet sheet = sheet("Synthèse", 46, 60, 14, 14);
		row(sheet, "Bilan des logements").getCell(0).setCellStyle(title);
		row(sheet, "Source", balance.source().name() + " " + balance.source().vintage() + " (" + balance.source().licence() + ")");
		row(sheet, "Calculé le", DATE.format(balance.computedAt()));
		request.filters().forEach(filter -> row(sheet, filter.label(), filter.value()));

		section(sheet, "Logements", "Logements", "Bâtiments", "Part");
		int all = housing(ALL);
		SHARES.forEach((item, label) -> tally(sheet, label, item, all));
		tally(sheet, "Total de référence", ALL, all).cellIterator().forEachRemaining(this::emphasize);
		tally(sheet, "Dont corrigés à la main", CORRECTED, all);
		row(sheet, "Bâtiments au nombre inconnu (jamais comptés comme zéro)", null, buildings(UNKNOWN));
		row(sheet, "Dont dans les territoires", null, communes.stream().mapToInt(CommuneBalanceDto::unknownInside).sum());

		section(sheet, "Équilibre des territoires", "Territoires");
		request.territories().stream().collect(Collectors.groupingBy(RankingDto::ranking, LinkedHashMap::new, Collectors.counting()))
				.forEach((ranking, count) -> row(sheet, ranking, count));
		row(sheet, "Territoires affichés", request.territories().size()).cellIterator().forEachRemaining(this::emphasize);
		row(sheet, "Dont dans les statistiques", request.territories().stream().filter(RankingDto::included).count());

		if (!request.statistics().isEmpty()) {
			section(sheet, "Logements par territoire", "Valeur");
			request.statistics().forEach(figure -> row(sheet, figure.label(), figure.value()));
		}
	}

	private void communes() {
		Sheet sheet = sheet("Communes", 26, 12, 14, 14, 14, 14, 14, 14, 14, 14, 16, 16, 14);
		List<Object> titles = new ArrayList<>(List.of("Commune", "Code INSEE", "Logements de référence"));
		titles.addAll(SHARES.values());
		titles.addAll(List.of("Dont corrigés à la main", "Bâtiments au nombre inconnu", "Dont dans les territoires", "Couverture des territoires"));
		header(sheet, titles);
		for (CommuneBalanceDto commune : communes) {
			List<Object> values = new ArrayList<>(List.of(commune.name(), commune.inseeCode(), commune.items().get(ALL).housing()));
			SHARES.keySet().forEach(item -> values.add(commune.items().get(item).housing()));
			int inside = perimeter(commune, false);
			values.add(commune.items().get(CORRECTED).housing());
			values.add(commune.items().get(UNKNOWN).buildings());
			values.add(commune.unknownInside());
			values.add(inside == 0 ? null : new Percent((double) commune.items().get(ASSIGNED).housing() / inside));
			row(sheet, values.toArray());
		}
		filter(sheet, titles.size());
	}

	private void territories() {
		Sheet sheet = sheet("Territoires", 16, 24, 12, 12, 14, 34, 12, 14, 16, 14, 14);
		List<Object> titles = List.of("Territoire", "Commune", "Type", "Logements", "Le nombre est", "Classement", "Référence", "Part de la référence",
				"Résidences partagées, à ne pas additionner (logements)", "Débords à vérifier (logements)", "Bâtiments au nombre inconnu");
		header(sheet, titles);
		Map<UUID, TerritoryBalanceDto> known = balance.territories().stream().collect(Collectors.toMap(TerritoryBalanceDto::id, Function.identity()));
		request.territories().stream().filter(ranking -> known.containsKey(ranking.id()))
				.sorted(Comparator.comparing((RankingDto ranking) -> known.get(ranking.id()).city()).thenComparing(ranking -> known.get(ranking.id()).name()))
				.forEach(ranking -> {
			TerritoryBalanceDto territory = known.get(ranking.id());
			TerritoryHousingDto housing = territory.housing();
			Integer count = housing.housingCount();
			boolean compared = ranking.reference() != null && ranking.reference() > 0 && count != null;
			row(sheet, territory.name(), territory.city(), type(territory.type()), count,
					count == null ? "inconnu" : housing.status() == HousingStatus.COMPLETE ? "complet" : "un minimum",
					ranking.ranking(), ranking.reference(), compared ? new Percent(count / ranking.reference()) : null,
					housing.sharedHousing(), housing.overflowHousing(), housing.unknownToCheck());
		});
		filter(sheet, titles.size());
	}

	private void simulation() {
		Sheet sheet = sheet("Simulation", 46, 16, 16, 16, 18, 18, 12, 40);
		Cell target = row(sheet, "Objectif de logements par territoire (modifiable)").createCell(1);
		target.setCellStyle(input);
		if (request.target() != null) {
			target.setCellValue(request.target());
		}
		row(sheet, "Logements retenus", request.wholeCommune() ? "Toute la commune" : "Territoires actuels");
		row(sheet, "Aide à la décision : aucun territoire n'est modifié. Zones d'activités et bâtiments exclus ne comptent pas.");
		row(sheet);
		header(sheet, List.of("Commune", "Logements", "Territoires actuels", "Territoires théoriques", "S'ils ont " + request.largePercent() + " % de l'objectif",
				"S'ils ont " + request.smallPercent() + " % de l'objectif", "Écart", "Remarque"));
		int first = sheet.getLastRowNum() + 2;
		for (CommuneBalanceDto commune : communes) {
			int housing = perimeter(commune, request.wholeCommune());
			long current = balance.territories().stream().filter(territory -> territory.city().equals(commune.name())).count();
			if (housing == 0 && current == 0) {
				continue;
			}
			int unknown = request.wholeCommune() ? commune.items().get(UNKNOWN).buildings() : commune.unknownInside();
			int line = sheet.getLastRowNum() + 2;
			row(sheet, commune.name(), housing, current, needed(line, 100), needed(line, request.largePercent()), needed(line, request.smallPercent()),
					new Formula("IF($B$1>0,D%1$d-C%1$d,\"\")".formatted(line)),
					unknown == 0 ? null : "Un minimum : " + unknown + (unknown == 1 ? " bâtiment" : " bâtiments") + " au nombre inconnu");
		}
		int last = sheet.getLastRowNum() + 1;
		if (last >= first) {
			List<Object> total = new ArrayList<>(List.of("Total"));
			for (char column = 'B'; column <= 'G'; column++) {
				total.add(new Formula("SUM(%1$c%2$d:%1$c%3$d)".formatted(column, first, last)));
			}
			row(sheet, total.toArray()).cellIterator().forEachRemaining(this::emphasize);
		}
	}

	/** Territoires qu'il faut à cette part de l'objectif, arrondi au supérieur. */
	private static Formula needed(int line, int percent) {
		return new Formula("IF($B$1>0,ROUNDUP(100*B%d/(%d*$B$1),0),\"\")".formatted(line, percent));
	}

	private void pending() {
		Sheet sheet = sheet("Bâtiments à traiter", 18, 24, 60, 12, 14, 40, 28);
		List<Object> titles = List.of("À faire", "Commune", "Adresses", "Logements", "Surface au sol (m²)", "Territoires", "Identifiant BDNB");
		header(sheet, titles);
		for (Pending item : pending) {
			HousingGroupDto group = item.group();
			row(sheet, item.item() == UNKNOWN ? "Nombre inconnu" : SHARES.get(item.item()), item.commune(), String.join(" ; ", group.addresses()),
					item.item() == UNKNOWN ? null : item.housing(), group.area(),
					// Sans les territoires voisins, qu'il ne touche pas ; 0 % est un arrondi vers le bas
					group.territories().stream().filter(territory -> territory.coveragePercent() > 0 || territory.distanceMeters() == 0)
							.map(GroupTerritoryDto::name).collect(Collectors.joining(", ")), group.id());
		}
		filter(sheet, titles.size());
	}

	/** Logements des territoires actuels, avec ceux qui restent à attribuer, ou de toute la commune. */
	private static int perimeter(CommuneBalanceDto commune, boolean whole) {
		Map<HousingBalanceItem, TallyDto> items = commune.items();
		return items.get(ASSIGNED).housing() + items.get(TO_DISTRIBUTE).housing() + items.get(OVERFLOW).housing()
				+ (whole ? items.get(OUTSIDE).housing() : 0);
	}

	private int housing(HousingBalanceItem item) {
		return communes.stream().mapToInt(commune -> commune.items().get(item).housing()).sum();
	}

	private int buildings(HousingBalanceItem item) {
		return communes.stream().mapToInt(commune -> commune.items().get(item).buildings()).sum();
	}

	private static String type(TerritoryType type) {
		return type == null ? null : type == TerritoryType.BUILDING ? "Immeuble" : "Pavillon";
	}

	private record Percent(double value) {
	}

	private record Formula(String text) {
	}

	private Sheet sheet(String name, int... widths) {
		Sheet sheet = workbook.createSheet(name);
		// Largeurs fixes : les mesurer demande des polices, absentes du conteneur
		for (int column = 0; column < widths.length; column++) {
			sheet.setColumnWidth(column, widths[column] * CHARACTER);
		}
		return sheet;
	}

	private Row tally(Sheet sheet, String label, HousingBalanceItem item, int all) {
		return row(sheet, label, housing(item), buildings(item), all == 0 ? null : new Percent((double) housing(item) / all));
	}

	private void section(Sheet sheet, Object... titles) {
		row(sheet);
		header(sheet, List.of(titles));
	}

	private void header(Sheet sheet, List<Object> titles) {
		row(sheet, titles.toArray()).cellIterator().forEachRemaining(cell -> cell.setCellStyle(header));
	}

	/** Titres figés et filtre automatique, pour une feuille qui n'est qu'un tableau. */
	private static void filter(Sheet sheet, int columns) {
		sheet.createFreezePane(1, 1);
		sheet.setAutoFilter(new CellRangeAddress(0, sheet.getLastRowNum(), 0, columns - 1));
	}

	private void emphasize(Cell cell) {
		CellStyle style = workbook.createCellStyle();
		style.cloneStyleFrom(cell.getCellStyle());
		style.setFont(bold);
		cell.setCellStyle(style);
	}

	private Row row(Sheet sheet, Object... values) {
		Row row = sheet.createRow(sheet.getLastRowNum() + 1);
		for (int column = 0; column < values.length; column++) {
			Object value = values[column];
			if (value == null) {
				continue;
			}
			Cell cell = row.createCell(column);
			switch (value) {
				case Percent share -> {
					cell.setCellValue(share.value());
					cell.setCellStyle(percent);
				}
				case Formula formula -> {
					cell.setCellFormula(formula.text());
					cell.setCellStyle(integer);
				}
				case Double number -> cell.setCellValue(number);
				case Number number -> {
					cell.setCellValue(number.doubleValue());
					cell.setCellStyle(integer);
				}
				default -> {
					String text = value.toString();
					cell.setCellValue(text.substring(0, Math.min(text.length(), SpreadsheetVersion.EXCEL2007.getMaxTextLength())));
				}
			}
		}
		return row;
	}
}
