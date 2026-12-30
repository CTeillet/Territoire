package com.teillet.territoire.service.impl;

import tools.jackson.core.JacksonException;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import com.teillet.territoire.dto.AccessSettingsDto;
import com.teillet.territoire.dto.DurationSettingsDto;
import com.teillet.territoire.dto.HousingSettingsDto;
import com.teillet.territoire.dto.MapThemeSettingsDto;
import com.teillet.territoire.dto.ReminderSettingsDto;
import com.teillet.territoire.enums.MapView;
import com.teillet.territoire.enums.PlanTheme;
import com.teillet.territoire.model.Setting;
import com.teillet.territoire.repository.SettingRepository;
import com.teillet.territoire.service.ISettingService;
import com.teillet.territoire.utils.MessageTemplateRenderer;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.Arrays;
import java.util.Collection;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

@Service
@RequiredArgsConstructor
@Slf4j
public class SettingService implements ISettingService {

    /** Thèmes des cartes, gardés en JSON dans une colonne de la table des réglages. */
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<Map<MapView, List<PlanTheme>>> MAP_THEMES_TYPE = new TypeReference<>() {};

    public static final String DEFAULT_ASSIGNMENT_MESSAGE = """
            Bonjour {{ person.firstName }},

            Le territoire {{ territory.name }}{% if territory.city %} ({{ territory.city }}){% endif %} t'a été attribué, à rendre avant le {{ territory.dueDate }}.

            Retrouve tes territoires (carte, adresses à ne pas visiter) et rends-les quand tu as terminé :
            {{ link }}""";

    public static final String DEFAULT_ACCESS_LINK_MESSAGE = """
            Bonjour {{ person.firstName }},

            Voici ton lien personnel pour consulter tes territoires (carte, adresses à ne pas visiter) et les rendre quand tu as terminé :
            {{ link }}

            Ce lien t'est réservé, merci de ne pas le partager.""";

    /** Durée d'attribution et d'attente tant qu'elles n'ont pas été réglées dans les paramètres. */
    public static final int DEFAULT_DURATION_MONTHS = 4;
    /** Délai avant une nouvelle relance tant qu'il n'a pas été réglé dans les paramètres. */
    public static final int DEFAULT_REMINDER_DELAY_DAYS = 14;
    private static final int DEFAULT_HOUSING_COVERAGE_PERCENT = 95;
    private static final int DEFAULT_HOUSING_NEARBY_METERS = 25;
    private static final int DEFAULT_HOUSING_VERY_SMALL_PERCENT = 50;
    private static final int DEFAULT_HOUSING_SMALL_PERCENT = 80;
    private static final int DEFAULT_HOUSING_LARGE_PERCENT = 120;
    private static final int DEFAULT_HOUSING_VERY_LARGE_PERCENT = 150;

    private final SettingRepository settingRepository;
    private final MessageTemplateRenderer templateRenderer;

    private Setting getSingleton() {
        Optional<Setting> existing = settingRepository.findAll().stream().findFirst();
        return existing.orElseGet(() -> settingRepository.save(Setting.builder().publishersCount(0).build()));
    }

    @Override
    public Integer getPublishersCount() {
        return Optional.ofNullable(getSingleton().getPublishersCount()).orElse(0);
    }

    @Override
    public Integer updatePublishersCount(Integer count) {
        Setting s = getSingleton();
        s.setPublishersCount(count);
        settingRepository.save(s);
        return s.getPublishersCount();
    }

    @Override
    public String getLateReminderMessage() {
        return Optional.ofNullable(getSingleton().getLateReminderMessage()).orElse("");
    }

    @Override
    public String updateLateReminderMessage(String message) {
        Setting s = getSingleton();
        s.setLateReminderMessage(message);
        settingRepository.save(s);
        return s.getLateReminderMessage();
    }

    @Override
    public ReminderSettingsDto getReminderSettings() {
        return ReminderSettingsDto.builder()
                .delayDays(Optional.ofNullable(getSingleton().getReminderDelayDays()).orElse(DEFAULT_REMINDER_DELAY_DAYS))
                .build();
    }

    @Override
    public ReminderSettingsDto updateReminderSettings(ReminderSettingsDto settings) {
        Setting s = getSingleton();
        s.setReminderDelayDays(settings.getDelayDays());
        settingRepository.save(s);
        return getReminderSettings();
    }

    @Override
    public AccessSettingsDto getAccessSettings() {
        Setting s = getSingleton();
        return AccessSettingsDto.builder()
                .assignmentNotificationEnabled(Boolean.TRUE.equals(s.getAssignmentNotificationEnabled()))
                .assignmentMessage(orDefault(s.getAssignmentMessage(), DEFAULT_ASSIGNMENT_MESSAGE))
                .accessLinkMessage(orDefault(s.getAccessLinkMessage(), DEFAULT_ACCESS_LINK_MESSAGE))
                .territoryRequestPhone(s.getTerritoryRequestPhone())
                .build();
    }

    @Override
    public AccessSettingsDto updateAccessSettings(AccessSettingsDto settings) {
        templateRenderer.validate(settings.getAssignmentMessage());
        templateRenderer.validate(settings.getAccessLinkMessage());
        Setting s = getSingleton();
        s.setAssignmentNotificationEnabled(settings.isAssignmentNotificationEnabled());
        // Un gabarit vide revient au gabarit par défaut
        s.setAssignmentMessage(blankToNull(settings.getAssignmentMessage()));
        s.setAccessLinkMessage(blankToNull(settings.getAccessLinkMessage()));
        s.setTerritoryRequestPhone(blankToNull(settings.getTerritoryRequestPhone()));
        settingRepository.save(s);
        return getAccessSettings();
    }

    @Override
    public List<String> getLateReportRecipients() {
        String stored = getSingleton().getLateReportRecipients();
        return stored == null ? List.of() : normalizeRecipients(Arrays.asList(stored.split(",")));
    }

    @Override
    public List<String> updateLateReportRecipients(List<String> recipients) {
        List<String> normalized = normalizeRecipients(recipients == null ? List.of() : recipients);
        Setting s = getSingleton();
        s.setLateReportRecipients(normalized.isEmpty() ? null : String.join(",", normalized));
        settingRepository.save(s);
        return normalized;
    }

    @Override
    public DurationSettingsDto getDurationSettings() {
        Setting s = getSingleton();
        return DurationSettingsDto.builder()
                .assignmentDurationMonths(Optional.ofNullable(s.getAssignmentDurationMonths()).orElse(DEFAULT_DURATION_MONTHS))
                .pendingDurationMonths(Optional.ofNullable(s.getPendingDurationMonths()).orElse(DEFAULT_DURATION_MONTHS))
                .build();
    }

    @Override
    public DurationSettingsDto updateDurationSettings(DurationSettingsDto durations) {
        Setting s = getSingleton();
        s.setAssignmentDurationMonths(durations.getAssignmentDurationMonths());
        s.setPendingDurationMonths(durations.getPendingDurationMonths());
        settingRepository.save(s);
        return getDurationSettings();
    }

    @Override
    public HousingSettingsDto getHousingSettings() {
        return toHousingSettings(getSingleton());
    }

    private static HousingSettingsDto toHousingSettings(Setting s) {
        return HousingSettingsDto.builder()
                .enabled(Optional.ofNullable(s.getHousingEnabled()).orElse(true))
                .coveragePercent(Optional.ofNullable(s.getHousingCoveragePercent()).orElse(DEFAULT_HOUSING_COVERAGE_PERCENT))
                .nearbyMeters(Optional.ofNullable(s.getHousingNearbyMeters()).orElse(DEFAULT_HOUSING_NEARBY_METERS))
                .verySmallPercent(Optional.ofNullable(s.getHousingVerySmallPercent()).orElse(DEFAULT_HOUSING_VERY_SMALL_PERCENT))
                .smallPercent(Optional.ofNullable(s.getHousingSmallPercent()).orElse(DEFAULT_HOUSING_SMALL_PERCENT))
                .largePercent(Optional.ofNullable(s.getHousingLargePercent()).orElse(DEFAULT_HOUSING_LARGE_PERCENT))
                .veryLargePercent(Optional.ofNullable(s.getHousingVeryLargePercent()).orElse(DEFAULT_HOUSING_VERY_LARGE_PERCENT))
                .target(s.getHousingTarget())
                .build();
    }

    @Override
    public HousingSettingsDto updateHousingSettings(HousingSettingsDto settings) {
        Setting s = getSingleton();
        s.setHousingEnabled(settings.getEnabled());
        s.setHousingCoveragePercent(settings.getCoveragePercent());
        s.setHousingNearbyMeters(settings.getNearbyMeters());
        s.setHousingVerySmallPercent(settings.getVerySmallPercent());
        s.setHousingSmallPercent(settings.getSmallPercent());
        s.setHousingLargePercent(settings.getLargePercent());
        s.setHousingVeryLargePercent(settings.getVeryLargePercent());
        s.setHousingTarget(settings.getTarget());
        HousingSettingsDto saved = toHousingSettings(s);
        if (saved.getVerySmallPercent() >= saved.getSmallPercent() || saved.getSmallPercent() > 100
                || saved.getLargePercent() < 100 || saved.getLargePercent() >= saved.getVeryLargePercent()) {
            throw new IllegalArgumentException("Les seuils des catégories doivent être croissants, de part et d'autre de 100 %");
        }
        settingRepository.save(s);
        return saved;
    }

    @Override
    public MapThemeSettingsDto getMapThemes() {
        return MapThemeSettingsDto.builder().maps(readMapThemes(getSingleton())).build();
    }

    @Override
    public List<PlanTheme> getMapThemes(MapView view) {
        return readMapThemes(getSingleton()).get(view);
    }

    @Override
    public MapThemeSettingsDto updateMapThemes(MapThemeSettingsDto settings) {
        Setting s = getSingleton();
        Map<MapView, List<PlanTheme>> themes = readMapThemes(s);
        settings.getMaps().forEach((view, chosen) -> {
            if (view != null) themes.put(view, ordered(chosen == null ? List.of() : chosen));
        });
        try {
            s.setMapThemes(JSON.writeValueAsString(themes));
        } catch (JacksonException e) {
            throw new IllegalStateException("Thèmes des cartes impossibles à enregistrer", e);
        }
        settingRepository.save(s);
        return MapThemeSettingsDto.builder().maps(themes).build();
    }

    /** Thèmes enregistrés, complétés des thèmes par défaut des cartes jamais réglées (ou d'un JSON illisible). */
    private static Map<MapView, List<PlanTheme>> readMapThemes(Setting s) {
        Map<MapView, List<PlanTheme>> stored = Map.of();
        if (s.getMapThemes() != null) {
            try {
                stored = JSON.readValue(s.getMapThemes(), MAP_THEMES_TYPE);
            } catch (JacksonException e) {
                log.warn("Thèmes des cartes illisibles, thèmes par défaut utilisés : {}", e.getMessage());
            }
        }
        Map<MapView, List<PlanTheme>> themes = new EnumMap<>(MapView.class);
        for (MapView view : MapView.values()) {
            List<PlanTheme> saved = stored.get(view);
            themes.put(view, saved != null ? ordered(saved) : ordered(view.defaultThemes()));
        }
        return themes;
    }

    /** Thèmes sans doublon, dans l'ordre de leur déclaration. */
    private static List<PlanTheme> ordered(Collection<PlanTheme> themes) {
        EnumSet<PlanTheme> set = EnumSet.noneOf(PlanTheme.class);
        themes.stream().filter(Objects::nonNull).forEach(set::add);
        return List.copyOf(set);
    }

    private static List<String> normalizeRecipients(List<String> recipients) {
        return recipients.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(r -> !r.isEmpty())
                .distinct()
                .toList();
    }

    private static String orDefault(String value, String defaultValue) {
        return value == null || value.isBlank() ? defaultValue : value;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
