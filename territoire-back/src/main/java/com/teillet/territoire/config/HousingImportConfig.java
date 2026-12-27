package com.teillet.territoire.config;

import com.teillet.territoire.repository.HousingImportRepository;
import com.teillet.territoire.service.IHousingImportService;
import com.teillet.territoire.service.impl.HousingImportService;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Service de la commande « logements », partagé avec l'API : activation, retour en arrière et nettoyage. */
@Configuration
public class HousingImportConfig {

	@Bean
	public IHousingImportService housingImportService(JdbcTemplate jdbc, PlatformTransactionManager transactionManager) {
		return new HousingImportService(new HousingImportRepository(jdbc), new TransactionTemplate(transactionManager));
	}
}
