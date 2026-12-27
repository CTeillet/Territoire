package com.teillet.territoire.dto;

import com.teillet.territoire.enums.HousingSourceType;

/** Version publiée par une source, plus récente que toutes celles chargées dans TMS. */
public record HousingVersionDto(HousingSourceType source, String vintage) {
}
