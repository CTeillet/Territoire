package com.teillet.territoire.dto;

import java.time.Instant;

public record HousingSourceDto(String name, String vintage, String licence, Instant loadedAt) {
}
