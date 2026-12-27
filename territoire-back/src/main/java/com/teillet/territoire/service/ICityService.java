package com.teillet.territoire.service;

import com.teillet.territoire.dto.AddCityDto;
import com.teillet.territoire.model.City;

import java.util.List;
import java.util.UUID;

public interface ICityService {
	City getCity(UUID id);
	City addCity(AddCityDto city);
	List<City> getCities();
	void deleteCity(UUID cityId);
	City updateCityColor(UUID cityId, String colorHex);

	/** Zones d'activités : les territoires de la ville sont hors de l'estimation des logements. */
	City updateCityBusiness(UUID cityId, boolean business);
}
