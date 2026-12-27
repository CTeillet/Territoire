package com.teillet.territoire.model;

import com.teillet.territoire.enums.HousingSourceType;
import com.teillet.territoire.enums.HousingUploadStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/** Suivi d'un fichier de logements envoyé depuis l'interface ; ce qui est reçu se lit sur le disque, pas ici. */
@Entity
@Table(name = "housing_upload")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class HousingUpload {
	@Id
	private UUID id;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 32)
	private HousingSourceType source;

	@Column(name = "file_name", nullable = false)
	private String fileName;

	/** Estimée pendant un téléchargement ; null si elle est inconnue ou si le téléchargement a échoué. */
	@Column(name = "file_size")
	private Long fileSize;

	@Enumerated(EnumType.STRING)
	@Column(nullable = false, length = 16)
	private HousingUploadStatus status;

	@Column(length = 64)
	private String vintage;

	@Column(columnDefinition = "TEXT")
	private String perimeter;

	@Column(name = "import_id")
	private UUID importId;

	@Column(columnDefinition = "TEXT")
	private String message;

	@Column(nullable = false)
	private String author;

	@Column(name = "created_at", nullable = false)
	private Instant createdAt;

	@Column(name = "updated_at", nullable = false)
	private Instant updatedAt;
}
