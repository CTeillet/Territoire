package com.teillet.territoire.service.impl;

import com.teillet.territoire.dto.TerritoryReminderDto;
import com.teillet.territoire.enums.TerritoryStatus;
import com.teillet.territoire.mapper.TerritoryReminderMapper;
import com.teillet.territoire.model.Person;
import com.teillet.territoire.model.Territory;
import com.teillet.territoire.model.TerritoryReminder;
import com.teillet.territoire.repository.TerritoryReminderRepository;
import com.teillet.territoire.service.IPersonService;
import com.teillet.territoire.service.ISettingService;
import com.teillet.territoire.service.ITerritoryReminderService;
import com.teillet.territoire.service.ITerritoryService;
import com.teillet.territoire.service.IWahaClient;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class TerritoryReminderService implements ITerritoryReminderService {

    private final TerritoryReminderRepository territoryReminderRepository;
    private final ITerritoryService territoryService;
    private final IPersonService personService;
    private final IWahaClient wahaClient;
    private final ISettingService settingService;

	@Override
    @Transactional
    public TerritoryReminderDto createReminder(List<UUID> territoryIds, UUID personId, String notes) {
        List<Territory> territories = territoryIds.stream()
                .map(territoryService::getTerritory)
                .collect(Collectors.toList());

        Person person = personService.getPerson(personId);

        requireTerritoryToRemind(territories, personId);

        TerritoryReminder reminder = TerritoryReminder.builder()
                .territories(territories)
                .person(person)
                .reminderDate(LocalDate.now())
                .notes(notes)
                .build();
        
        TerritoryReminder savedReminder = territoryReminderRepository.save(reminder);
        log.info("Rappel créé pour le territoire {} et la personne {}", territories,
                person.getFirstName() + " " + person.getLastName());
        
        return TerritoryReminderMapper.toDto(savedReminder);
    }

    /**
     * Pas de {@code @Transactional} ici : le rappel est enregistré (et validé) AVANT l'envoi, puis supprimé si l'envoi échoue.
     * Ainsi un message WhatsApp parti est toujours tracé en base, et on ne peut pas renvoyer deux fois le même rappel
     * à cause d'une trace perdue.
     */
    @Override
    public TerritoryReminderDto sendWhatsAppReminder(List<UUID> territoryIds, UUID personId, String message) {
        if (territoryIds == null || territoryIds.isEmpty()) {
            throw new IllegalArgumentException("La liste des territoires ne peut pas être vide");
        }

        Person person = personService.getPerson(personId);
        if (person.getPhoneNumber() == null || person.getPhoneNumber().isBlank()) {
            throw new IllegalStateException("Aucun numéro de téléphone pour la personne");
        }
        if (message == null || message.isBlank()) {
            throw new IllegalArgumentException("Le message ne peut pas être vide");
        }

        // Load and validate territories
        List<Territory> territories = territoryIds.stream()
                .map(territoryService::getTerritory)
                .collect(Collectors.toList());

        for (Territory t : territories) {
            if (t.getStatus() != TerritoryStatus.LATE) {
                throw new IllegalStateException("Le territoire n'est pas en retard: " + t.getName());
            }
        }

        requireTerritoryToRemind(territories, personId);

        // persist reminder with messageSend and territories list
        TerritoryReminder reminder = TerritoryReminder.builder()
                .person(person)
                .reminderDate(LocalDate.now())
                .messageSend(message)
                .territories(territories)
                .build();

        TerritoryReminder saved = territoryReminderRepository.save(reminder);

        // send WhatsApp message once ; en cas d'échec, on retire le rappel pour pouvoir réessayer
        try {
            wahaClient.sendMessage(person.getPhoneNumber(), message);
        } catch (RuntimeException e) {
            log.error("Échec de l'envoi WhatsApp à {} : le rappel enregistré est annulé", person.getPhoneNumber(), e);
            territoryReminderRepository.delete(saved);
            throw e;
        }
        log.info("Rappel WhatsApp envoyé à {} pour {} territoire(s)", person.getPhoneNumber(), territories.size());
        return TerritoryReminderMapper.toDto(saved);
    }

    @Override
    public List<TerritoryReminderDto> getRemindersByTerritory(UUID territoryId) {
        // Verify territory exists
        territoryService.getTerritory(territoryId);
        
        List<TerritoryReminder> reminders = territoryReminderRepository.findByTerritories_Id(territoryId);
        return reminders.stream()
                .map(TerritoryReminderMapper::toDto)
                .collect(Collectors.toList());
    }

    @Override
    public List<TerritoryReminderDto> getRemindersByPerson(UUID personId) {
        // Verify person exists
        personService.getPerson(personId);
        
        List<TerritoryReminder> reminders = territoryReminderRepository.findByPerson_Id(personId);
        return reminders.stream()
                .map(TerritoryReminderMapper::toDto)
                .collect(Collectors.toList());
    }

    @Override
    public List<TerritoryReminderDto> getAllReminders() {
        List<TerritoryReminder> reminders = territoryReminderRepository.findAll();
        return reminders.stream()
                .map(TerritoryReminderMapper::toDto)
                .collect(Collectors.toList());
    }

    /**
     * Seuls comptent les rappels de l'attribution en cours (un territoire prolongé peut être relancé à nouveau) datant de
     * moins du délai réglé : au-delà, la personne n'a pas donné de nouvelles et peut être relancée.
     */
    @Override
    public boolean hasRecentReminder(UUID territoryId, UUID personId) {
        return hasReminderAfter(territoryId, personId, LocalDate.now().minusDays(reminderDelayDays()));
    }

    private boolean hasReminderAfter(UUID territoryId, UUID personId, LocalDate after) {
        return territoryReminderRepository.existsDuringCurrentAssignmentAfter(territoryId, personId, after);
    }

    private int reminderDelayDays() {
        return settingService.getReminderSettings().getDelayDays();
    }

    /** Refuse une relance qui ne concernerait que des territoires rappelés il y a moins du délai réglé. */
    private void requireTerritoryToRemind(List<Territory> territories, UUID personId) {
        int delayDays = reminderDelayDays();
        LocalDate after = LocalDate.now().minusDays(delayDays);
        if (territories.stream().allMatch(t -> hasReminderAfter(t.getId(), personId, after))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Tous les territoires sélectionnés ont été rappelés à cette personne il y a moins de %d jour%s"
                            .formatted(delayDays, delayDays > 1 ? "s" : ""));
        }
    }
}