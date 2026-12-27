package com.teillet.territoire.scheduling;

import com.teillet.territoire.service.IHousingUploadService;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Fichiers de logements envoyés depuis l'interface : reprise au démarrage, et rien ne reste sur le disque sans raison. */
@Component
@RequiredArgsConstructor
public class HousingUploadJobs {
	private final IHousingUploadService service;

	@EventListener(ApplicationReadyEvent.class)
	public void recover() {
		service.recover();
	}

	@Scheduled(cron = "0 30 * * * *", zone = "Europe/Paris")
	public void purge() {
		service.purgeStale();
	}
}
