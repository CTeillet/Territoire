package com.teillet.territoire.model;

import jakarta.persistence.*;
import lombok.*;

@Entity
@Table(name = "setting")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Setting {
    @Id
    @GeneratedValue(strategy = GenerationType.AUTO)
    private java.util.UUID id;

    @Column(name = "publishers_count")
    private Integer publishersCount;

    @Column(name = "late_reminder_message", columnDefinition = "TEXT")
    private String lateReminderMessage;

    /** Délai en jours avant de pouvoir relancer à nouveau une personne sans nouvelles. Null = 14 jours. */
    @Column(name = "reminder_delay_days")
    private Integer reminderDelayDays;

    /** Envoi automatique d'un message WhatsApp (avec le lien personnel) à chaque attribution. Null = désactivé. */
    @Column(name = "assignment_notification_enabled")
    private Boolean assignmentNotificationEnabled;

    /** Gabarit Liquid du message envoyé à l'attribution (null = gabarit par défaut). */
    @Column(name = "assignment_message", columnDefinition = "TEXT")
    private String assignmentMessage;

    /** Gabarit Liquid du message d'envoi du lien personnel (null = gabarit par défaut). */
    @Column(name = "access_link_message", columnDefinition = "TEXT")
    private String accessLinkMessage;

    /** Numéro WhatsApp (format international) prévenu à chaque demande de nouveau territoire. Null = pas de message. */
    @Column(name = "territory_request_phone")
    private String territoryRequestPhone;

    /** Adresses e-mail (séparées par des virgules) qui reçoivent chaque semaine la liste des territoires en retard. Null = aucun envoi. */
    @Column(name = "late_report_recipients", columnDefinition = "TEXT")
    private String lateReportRecipients;

    /** Durée d'une attribution en mois (échéance d'une nouvelle attribution, prolongation par défaut). Null = 4 mois. */
    @Column(name = "assignment_duration_months")
    private Integer assignmentDurationMonths;

    /** Durée en mois pendant laquelle un territoire rendu reste en attente avant d'être disponible. Null = 4 mois. */
    @Column(name = "pending_duration_months")
    private Integer pendingDurationMonths;

    /** Thèmes du Plan IGN de chaque carte, en JSON ({"TERRITORIES": ["PLACES", ...]}). Null = thèmes par défaut. */
    @Column(name = "map_themes", columnDefinition = "TEXT")
    private String mapThemes;

    /** Estimation des logements affichée. Null = oui. */
    @Column(name = "housing_enabled")
    private Boolean housingEnabled;

    /** Part d'un bâtiment (en %) à l'intérieur d'un territoire pour y compter ses logements. Null = 95 %. */
    @Column(name = "housing_coverage_percent")
    private Integer housingCoveragePercent;

    /** Distance (en mètres) jusqu'à laquelle un bâtiment hors territoire est signalé. Null = 25 m. */
    @Column(name = "housing_nearby_meters")
    private Integer housingNearbyMeters;

    /** Seuils des catégories d'équilibre, en % de la référence. Null = 50, 80, 120 et 150 %. */
    @Column(name = "housing_very_small_percent")
    private Integer housingVerySmallPercent;

    @Column(name = "housing_small_percent")
    private Integer housingSmallPercent;

    @Column(name = "housing_large_percent")
    private Integer housingLargePercent;

    @Column(name = "housing_very_large_percent")
    private Integer housingVeryLargePercent;

    /** Logements voulus par territoire. Null = aucun objectif. */
    @Column(name = "housing_target")
    private Integer housingTarget;

    /** Dernier message WhatsApp parti (tous messages confondus). Écrit par SettingRepository, jamais par save(). */
    @Column(name = "whatsapp_last_success_at")
    private java.time.Instant whatsappLastSuccessAt;

    /** Dernier échec d'envoi WhatsApp et son motif : après le dernier succès, les messages ne partent plus. */
    @Column(name = "whatsapp_last_failure_at")
    private java.time.Instant whatsappLastFailureAt;

    @Column(name = "whatsapp_last_failure", columnDefinition = "TEXT")
    private String whatsappLastFailure;
}
