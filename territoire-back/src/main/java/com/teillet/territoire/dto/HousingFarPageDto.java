package com.teillet.territoire.dto;

import java.util.List;

/** Page de bâtiments avec logements loin de tout territoire. */
public record HousingFarPageDto(long total, long totalHousing, int page, int pageSize, List<HousingGroupDto> groups) {
}
