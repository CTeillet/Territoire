package com.teillet.territoire.controller;

import com.teillet.territoire.dto.AccessSettingsDto;
import com.teillet.territoire.dto.DurationSettingsDto;
import com.teillet.territoire.dto.HousingSettingsDto;
import com.teillet.territoire.dto.MapThemeSettingsDto;
import com.teillet.territoire.dto.ReminderSettingsDto;
import com.teillet.territoire.service.ISettingService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
class SettingController {

    private final ISettingService settingService;

    @GetMapping("/publishers-count")
    public ResponseEntity<Integer> getPublishersCount() {
        return ResponseEntity.ok(settingService.getPublishersCount());
    }

    @PutMapping("/publishers-count")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<Integer> updatePublishersCount(@RequestBody Integer count) {
        if (count == null || count < 0) {
            return ResponseEntity.badRequest().build();
        }
        return ResponseEntity.ok(settingService.updatePublishersCount(count));
    }

    @GetMapping("/late-reminder-message")
    public ResponseEntity<String> getLateReminderMessage() {
        return ResponseEntity.ok(settingService.getLateReminderMessage());
    }

    @PutMapping("/late-reminder-message")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<String> updateLateReminderMessage(@RequestBody String message) {
        // Allow empty message to reset; trim excessive whitespace
        String sanitized = message == null ? "" : message.trim();
        return ResponseEntity.ok(settingService.updateLateReminderMessage(sanitized));
    }

    /** Lu par tous : la page des retards en déduit les personnes à relancer. */
    @GetMapping("/relances")
    public ResponseEntity<ReminderSettingsDto> getReminderSettings() {
        return ResponseEntity.ok(settingService.getReminderSettings());
    }

    @PutMapping("/relances")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<ReminderSettingsDto> updateReminderSettings(@Valid @RequestBody ReminderSettingsDto settings) {
        return ResponseEntity.ok(settingService.updateReminderSettings(settings));
    }

    @GetMapping("/acces-numerique")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<AccessSettingsDto> getAccessSettings() {
        return ResponseEntity.ok(settingService.getAccessSettings());
    }

    @PutMapping("/acces-numerique")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<AccessSettingsDto> updateAccessSettings(@Valid @RequestBody AccessSettingsDto settings) {
        return ResponseEntity.ok(settingService.updateAccessSettings(settings));
    }

    /** Lu par tous : la durée d'attribution sert aussi aux fenêtres de prolongation et de modification des dates. */
    @GetMapping("/durees")
    public ResponseEntity<DurationSettingsDto> getDurationSettings() {
        return ResponseEntity.ok(settingService.getDurationSettings());
    }

    @PutMapping("/durees")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<DurationSettingsDto> updateDurationSettings(@Valid @RequestBody DurationSettingsDto durations) {
        return ResponseEntity.ok(settingService.updateDurationSettings(durations));
    }

    @GetMapping("/logements")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<HousingSettingsDto> getHousingSettings() {
        return ResponseEntity.ok(settingService.getHousingSettings());
    }

    @PutMapping("/logements")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<HousingSettingsDto> updateHousingSettings(@Valid @RequestBody HousingSettingsDto settings) {
        return ResponseEntity.ok(settingService.updateHousingSettings(settings));
    }

    /** Lu par tous : chaque carte de l'application montre les thèmes du Plan IGN réglés pour elle. */
    @GetMapping("/cartes")
    public ResponseEntity<MapThemeSettingsDto> getMapThemes() {
        return ResponseEntity.ok(settingService.getMapThemes());
    }

    @PutMapping("/cartes")
    @PreAuthorize("hasRole('ADMIN') or hasRole('SUPERVISEUR')")
    public ResponseEntity<MapThemeSettingsDto> updateMapThemes(@Valid @RequestBody MapThemeSettingsDto settings) {
        return ResponseEntity.ok(settingService.updateMapThemes(settings));
    }
}
