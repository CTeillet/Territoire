package com.teillet.territoire.record;

/** Adresse de la BAN citée par la BDNB ; {@code wkt} (point en Lambert-93) est null si la source ne la situe pas. */
public record HousingAddressRow(String banKey, String inseeCode, String label, String wkt) {
}
