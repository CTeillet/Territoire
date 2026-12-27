package com.teillet.territoire.repository;

import com.teillet.territoire.enums.HousingUploadStatus;
import com.teillet.territoire.model.HousingUpload;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface HousingUploadRepository extends JpaRepository<HousingUpload, UUID> {
	/** Envois à terminer, à reprendre ou à abandonner : un seul au plus. */
	List<HousingUpload> findByStatusNot(HousingUploadStatus status);

	Optional<HousingUpload> findFirstByOrderByCreatedAtDesc();
}
