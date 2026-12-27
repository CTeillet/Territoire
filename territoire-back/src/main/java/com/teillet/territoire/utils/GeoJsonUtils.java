package com.teillet.territoire.utils;

import com.teillet.territoire.dto.BlockDto;
import com.teillet.territoire.model.Block;
import com.teillet.territoire.model.Territory;
import org.geotools.api.feature.simple.SimpleFeature;
import org.geotools.api.feature.simple.SimpleFeatureType;

import org.geotools.data.collection.ListFeatureCollection;
import org.geotools.feature.simple.SimpleFeatureBuilder;
import org.geotools.feature.simple.SimpleFeatureTypeBuilder;
import org.geotools.geojson.feature.FeatureJSON;
import org.geotools.geojson.geom.GeometryJSON;
import org.locationtech.jts.geom.*;

import java.io.IOException;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

public class GeoJsonUtils {

	private static final int DECIMAL_PRECISION = 6;
	public static final String BLOCK = "BLOCK";
	public static final String CONCAVE_HULL = "CONCAVE_HULL";


	public static String convertToGeoJSON(List<Territory> territories) throws IOException {
		// Définir le type de feature
		SimpleFeatureType featureType = createTerritoryFeatureType();

		// Créer une collection de features
		ListFeatureCollection featureCollection = new ListFeatureCollection(featureType);
		for (Territory territory : territories) {
			featureCollection.add(createTerritoryFeature(featureType, territory));
		}

		// Convertir en GeoJSON
		GeometryJSON geometryJSON = new GeometryJSON(DECIMAL_PRECISION);
		FeatureJSON featureJSON = new FeatureJSON(geometryJSON);
		return featureJSON.toString(featureCollection);
	}

	public static String convertToGeoJSON(List<Block> blocks, MultiPolygon concaveHull) throws IOException {
		// Définir le type de feature
		SimpleFeatureType featureType = createPolygonFeatureType();
		SimpleFeatureType featureTypeMultiPolygon = createMultiPolygonFeatureType();

		// Créer une collection de features
		ListFeatureCollection featureCollection = new ListFeatureCollection(featureType);
		for (Block block : blocks) {
			featureCollection.add(createPolygonFeature(featureType, block.getBlock(), block.getId().toString()));
		}

		if (concaveHull != null) {
			featureCollection.add(createMultiPolygonFeature(featureTypeMultiPolygon, concaveHull));
		}

		// Convertir en GeoJSON
		GeometryJSON geometryJSON = new GeometryJSON(DECIMAL_PRECISION);
		return new FeatureJSON(geometryJSON).toString(featureCollection);
	}

	public static String convertToGeoJSONCampaign(List<Territory> territories, List<Territory> remainingTerritories) throws IOException {
		// Définir le type de feature
		SimpleFeatureType featureType = createTerritoryFeatureTypeCampaign();

		// Créer une collection de features
		ListFeatureCollection featureCollection = new ListFeatureCollection(featureType);
		for (Territory territory : territories) {
			featureCollection.add(createTerritoryFeatureCampaign(featureType, territory, !remainingTerritories.contains(territory)));
		}

		// Convertir en GeoJSON
		GeometryJSON geometryJSON = new GeometryJSON(DECIMAL_PRECISION);
		FeatureJSON featureJSON = new FeatureJSON(geometryJSON);
		return featureJSON.toString(featureCollection);
	}

	public static String convertToGeoJSONCoverage(List<Territory> territories, java.util.Set<java.util.UUID> notAssignedTerritoryIds) throws IOException {
		// Définir le type de feature
		SimpleFeatureType featureType = createTerritoryFeatureTypeCoverage();

		// Créer une collection de features
		ListFeatureCollection featureCollection = new ListFeatureCollection(featureType);
		for (Territory territory : territories) {
			featureCollection.add(createTerritoryFeatureCoverage(featureType, territory, !notAssignedTerritoryIds.contains(territory.getId())));
		}

		// Convertir en GeoJSON
		GeometryJSON geometryJSON = new GeometryJSON(DECIMAL_PRECISION);
		FeatureJSON featureJSON = new FeatureJSON(geometryJSON);
		return featureJSON.toString(featureCollection);
	}

	private static SimpleFeatureType createTerritoryFeatureType() {
		SimpleFeatureTypeBuilder builder = new SimpleFeatureTypeBuilder();
		builder.setName("Territory");
		builder.add("id", String.class);
		builder.add("name", String.class);
		builder.add("status", String.class);
		builder.add("city", String.class);
		builder.add("lastVisitedOn", String.class);
		builder.add("assignedTo", String.class);
		builder.add("assignedOn", String.class);
		builder.add("waitedFor", String.class);
		builder.add("type", String.class);
		builder.add("geometry", MultiPolygon.class);
		builder.add("assignments", List.class);
		builder.add("territoryMapId", String.class);
		builder.add("lost", Boolean.class);
		// Cherchée par la recherche de la liste des territoires (front)
		builder.add("note", String.class);
		return builder.buildFeatureType();
	}

	private static SimpleFeatureType createTerritoryFeatureTypeCampaign() {
		SimpleFeatureTypeBuilder builder = new SimpleFeatureTypeBuilder();
		builder.setName("Territory");
		builder.add("id", String.class);
		builder.add("name", String.class);
		builder.add("type", String.class);
		builder.add("usedInCampaign", Boolean.class);
		builder.add("geometry", MultiPolygon.class);
		return builder.buildFeatureType();
	}

	private static SimpleFeatureType createTerritoryFeatureTypeCoverage() {
		SimpleFeatureTypeBuilder builder = new SimpleFeatureTypeBuilder();
		builder.setName("Territory");
		builder.add("id", String.class);
		builder.add("name", String.class);
		builder.add("city", String.class);
		builder.add("type", String.class);
		builder.add("parcouru", Boolean.class);
		builder.add("geometry", MultiPolygon.class);
		return builder.buildFeatureType();
	}

	private static SimpleFeatureType createPolygonFeatureType() {
		SimpleFeatureTypeBuilder builder = new SimpleFeatureTypeBuilder();
		builder.setName("Polygon");
		builder.add("id", String.class);
		builder.add("type", String.class);
		builder.add("geometry", Polygon.class);
		return builder.buildFeatureType();
	}
	private static SimpleFeatureType createMultiPolygonFeatureType() {
		SimpleFeatureTypeBuilder builder = new SimpleFeatureTypeBuilder();
		builder.setName("MultiPolygon");
		builder.add("id", String.class);
		builder.add("type", String.class);
		builder.add("geometry", MultiPolygon.class);
		return builder.buildFeatureType();
	}

	private static SimpleFeature createTerritoryFeature(SimpleFeatureType featureType, Territory territory) {
		SimpleFeatureBuilder featureBuilder = new SimpleFeatureBuilder(featureType);
		featureBuilder.add(territory.getId().toString());
		featureBuilder.add(territory.getName());
		featureBuilder.add(territory.getStatus().name());
		featureBuilder.add(territory.getCity().getName());
		featureBuilder.add(TerritoryUtils.getLastVisitedOn(territory));
		featureBuilder.add(TerritoryUtils.getAssignedTo(territory));
		featureBuilder.add(TerritoryUtils.getAssignedOn(territory));
		featureBuilder.add(TerritoryUtils.getWaitedFor(territory));
		featureBuilder.add(territory.getType());
		featureBuilder.add(territory.getConcaveHull());
		featureBuilder.add(territory.getAssignments());
		// Comme TerritoryMapper : le type MIME suffit à savoir qu'une carte existe, sans charger l'image
		featureBuilder.add(territory.getTerritoryMapContentType() != null ? territory.getId().toString() : null);
		featureBuilder.add(territory.isLost());
		featureBuilder.add(territory.getNote());
		return featureBuilder.buildFeature(null);
	}
	private static SimpleFeature createTerritoryFeatureCampaign(SimpleFeatureType featureType, Territory territory, boolean usedInCampaign) {
		SimpleFeatureBuilder featureBuilder = new SimpleFeatureBuilder(featureType);
		featureBuilder.add(territory.getId().toString());
		featureBuilder.add(territory.getName());
		featureBuilder.add(territory.getType());
		featureBuilder.add(usedInCampaign);
		featureBuilder.add(territory.getConcaveHull());
		return featureBuilder.buildFeature(null);
	}

	private static SimpleFeature createTerritoryFeatureCoverage(SimpleFeatureType featureType, Territory territory, boolean parcouru) {
		SimpleFeatureBuilder featureBuilder = new SimpleFeatureBuilder(featureType);
		featureBuilder.add(territory.getId().toString());
		featureBuilder.add(territory.getName());
		featureBuilder.add(territory.getCity().getName());
		featureBuilder.add(territory.getType());
		featureBuilder.add(parcouru);
		featureBuilder.add(territory.getConcaveHull());
		return featureBuilder.buildFeature(null);
	}

	private static SimpleFeature createMultiPolygonFeature(SimpleFeatureType featureType, MultiPolygon geom) {
		SimpleFeatureBuilder featureBuilder = new SimpleFeatureBuilder(featureType);
		featureBuilder.add(null);
		featureBuilder.add(GeoJsonUtils.CONCAVE_HULL);
		featureBuilder.add(geom);
		return featureBuilder.buildFeature(null);
	}

	private static SimpleFeature createPolygonFeature(SimpleFeatureType featureType, Polygon geom, String id) {
		SimpleFeatureBuilder featureBuilder = new SimpleFeatureBuilder(featureType);
		featureBuilder.add(id);
		featureBuilder.add(GeoJsonUtils.BLOCK);
		featureBuilder.add(geom);
		return featureBuilder.buildFeature(null);
	}

	/** @throws IllegalArgumentException si le tracé est vide, incomplet ou se croise : le motif est affichable */
	public static Polygon convertGeoJsonToPolygon(BlockDto blockDTO) {
		final GeometryFactory geometryFactory = new GeometryFactory(new PrecisionModel(), 4326);

		if (blockDTO.getCoordinates() == null || blockDTO.getCoordinates().isEmpty()
				|| blockDTO.getCoordinates().getFirst().stream().anyMatch(point -> point.size() < 2 || point.stream().anyMatch(Objects::isNull))) {
			throw new IllegalArgumentException("Le GeoJSON est vide ou invalide.");
		}

		// Extraction des coordonnées
		List<List<Double>> firstRing = blockDTO.getCoordinates().getFirst(); // On prend le premier anneau (extérieur).
		List<Coordinate> coordinateList = firstRing.stream()
				.map(coord -> new Coordinate(coord.getFirst(), coord.get(1))) // lng, lat -> Coordinate
				.collect(Collectors.toList());

		if (coordinateList.stream().distinct().count() < 3) {
			throw new IllegalArgumentException("Un pâté a au moins trois points.");
		}

		// Vérification : Ajouter le premier point à la fin si nécessaire
		if (!coordinateList.getFirst().equals(coordinateList.getLast())) {
			coordinateList.add(coordinateList.getFirst()); // Ajoute le premier point à la fin
		}

		// Conversion en tableau pour JTS
		Coordinate[] coordinates = coordinateList.toArray(new Coordinate[0]);

		Polygon polygon = geometryFactory.createPolygon(coordinates);
		if (!polygon.isValid()) {
			throw new IllegalArgumentException("Le tracé du pâté se croise : déplacez ou retirez un de ses points.");
		}
		return polygon;
	}
}
