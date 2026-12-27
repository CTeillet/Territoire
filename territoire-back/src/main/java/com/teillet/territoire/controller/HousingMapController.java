package com.teillet.territoire.controller;

import com.teillet.territoire.dto.HousingMapDto;
import com.teillet.territoire.dto.HousingMapPlaceDto;
import com.teillet.territoire.record.HousingTile;
import com.teillet.territoire.service.IHousingMapService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.List;

/** Carte des bâtiments du contrôle des logements. */
@RestController
@RequestMapping("/api/logements/carte")
@PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
@RequiredArgsConstructor
public class HousingMapController {
	static final String VECTOR_TILE = "application/vnd.mapbox-vector-tile";

	private final IHousingMapService housingMapService;

	/** Revérifiée à chaque fois, mais renvoyée seulement si l'estimation a changé : la carte ouverte se tient à jour à peu de frais. */
	@GetMapping
	public ResponseEntity<HousingMapDto> getMap() {
		HousingMapDto map = housingMapService.getMap();
		return ResponseEntity.ok().cacheControl(CacheControl.noCache().cachePrivate()).eTag("W/\"" + map.version() + "\"")
				.header(HttpHeaders.VARY, HttpHeaders.AUTHORIZATION).body(map);
	}

	@GetMapping("/batiments/{id}")
	public HousingMapPlaceDto getPlace(@PathVariable String id) {
		return housingMapService.getPlace(id);
	}

	/** Gardée par le navigateur : l'adresse contient la version, qui change avec l'estimation. */
	@GetMapping(value = "/tuiles/{zoom}/{x}/{y}", produces = VECTOR_TILE)
	public ResponseEntity<byte[]> getTile(@PathVariable int zoom, @PathVariable int x, @PathVariable int y, @RequestParam String version) {
		HousingTile tile = housingMapService.getTile(zoom, x, y, version);
		return ResponseEntity.ok()
				.cacheControl(tile.current() ? CacheControl.maxAge(Duration.ofDays(1)).cachePrivate().immutable() : CacheControl.noStore())
				// Un autre compte sur le même navigateur redemande la tuile, et ses droits sont vérifiés
				.header(HttpHeaders.VARY, HttpHeaders.AUTHORIZATION)
				.body(tile.content());
	}

	@GetMapping("/recherche")
	public List<HousingMapPlaceDto> search(@RequestParam(name = "texte") String text) {
		return housingMapService.search(text);
	}
}
