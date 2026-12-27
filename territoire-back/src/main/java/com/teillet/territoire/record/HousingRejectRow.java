package com.teillet.territoire.record;

/** Ligne de la source mise de côté : {@code line} est son numéro d'enregistrement, en-tête non compté. */
public record HousingRejectRow(String fileName, long line, String key, String reason) {
}
