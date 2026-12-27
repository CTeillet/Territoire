package com.teillet.territoire.record;

import com.teillet.territoire.enums.HousingPlacement;

import java.util.List;

/** @param contacts territoires concernés, le plus couvrant puis le plus proche d'abord ; zones d'activités comprises */
public record HousingGroupPlacement(HousingBuildings buildings, HousingPlacement placement, List<HousingContact> contacts) {
}
