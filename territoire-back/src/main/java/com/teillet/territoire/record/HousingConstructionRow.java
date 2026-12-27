package com.teillet.territoire.record;

/** Construction d'un groupe de bâtiments ; {@code wkt} en Lambert-93. */
public record HousingConstructionRow(String constructionId, String groupId, boolean fictiveGeometry, String wkt) {
}
