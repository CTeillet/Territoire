package com.teillet.territoire.record;

/** Commune d'une source ; {@code name} peut manquer. */
public record HousingCommune(String code, String name, int buildings) {
}
