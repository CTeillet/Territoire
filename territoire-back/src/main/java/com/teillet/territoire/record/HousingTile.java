package com.teillet.territoire.record;

/** @param current la tuile est bien celle de la version demandée : elle ne changera plus */
public record HousingTile(byte[] content, boolean current) {
}
