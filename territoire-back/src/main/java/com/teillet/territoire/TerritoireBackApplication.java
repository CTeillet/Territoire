package com.teillet.territoire;

import com.teillet.territoire.command.HousingCommand;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

import java.util.Arrays;

@SpringBootApplication
@EnableScheduling
@EnableAsync
public class TerritoireBackApplication {

	static void main(String[] args) {
		// Commande d'administration (README > Estimation des logements) : ne démarre pas l'API
		if (args.length > 0 && HousingCommand.NAME.equals(args[0])) {
			System.exit(HousingCommand.launch(Arrays.copyOfRange(args, 1, args.length)));
		}
		SpringApplication.run(TerritoireBackApplication.class, args);
	}

}
