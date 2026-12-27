package com.teillet.territoire.repository;

import com.teillet.territoire.record.HousingAddressRow;
import com.teillet.territoire.record.HousingConstructionLinkRow;
import com.teillet.territoire.record.HousingConstructionRow;
import com.teillet.territoire.record.HousingGroupAddressRow;
import com.teillet.territoire.record.HousingGroupRow;
import com.teillet.territoire.record.HousingImportReport;
import com.teillet.territoire.record.HousingImportRequest;
import com.teillet.territoire.record.HousingImportSummary;
import com.teillet.territoire.record.HousingObservationRow;
import com.teillet.territoire.record.HousingRejectRow;
import com.teillet.territoire.service.IHousingImportSink;
import com.teillet.territoire.utils.AddressLabels;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Données de référence des logements (migration V11), en JDBC plutôt qu'en entités : des dizaines de milliers de lignes
 * écrites par lots et jamais modifiées. Utilisé par la commande « logements », hors du contexte de l'API, et par l'API pour
 * activer, revenir en arrière et nettoyer (HousingImportConfig).
 */
@RequiredArgsConstructor
public class HousingImportRepository {
	private static final int BATCH_SIZE = 1000;
	/** Verrou des écritures (nombre arbitraire, propre à cette commande), libéré à la fin de la transaction. */
	private static final long LOCK_KEY = 7_460_110_001L;

	private final JdbcTemplate jdbc;

	/** @return false si un autre chargement ou une autre activation est en cours */
	public boolean tryLock() {
		return Boolean.TRUE.equals(jdbc.queryForObject("SELECT pg_try_advisory_xact_lock(?)", Boolean.class, LOCK_KEY));
	}

	public Optional<UUID> findImport(HousingImportRequest request, String sha256) {
		return jdbc.queryForList("""
				SELECT id FROM public.housing_import
				WHERE source = ? AND vintage = ? AND perimeter = ? AND sha256 = ? AND reader_version = ?
				""", UUID.class, request.source().name(), request.vintage(), request.perimeter(), sha256,
				request.source().getReaderVersion()).stream().findFirst();
	}

	/** Crée l'import avant ses lignes (clés étrangères) ; ses compteurs sont remplis par {@link #complete}. */
	public void create(UUID id, HousingImportRequest request, String sha256) {
		jdbc.update("""
				INSERT INTO public.housing_import (id, source, vintage, perimeter, file_name, sha256, reader_version, licence,
					source_url, loaded_at, group_count, housing_count, address_count, reject_count)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 0)
				""", id, request.source().name(), request.vintage(), request.perimeter(),
				request.file().getFileName().toString(), sha256, request.source().getReaderVersion(), request.source().getLicence(), request.sourceUrl(), Timestamp.from(Instant.now()));
	}

	public void complete(UUID id, HousingImportReport report) {
		jdbc.update("""
				UPDATE public.housing_import
				SET group_count = ?, housing_count = ?, address_count = ?, reject_count = ?
				WHERE id = ?
				""", report.groups(), report.housingCount(), report.addresses(), report.rejects(), id);
	}

	public Writer writer(UUID importId) {
		return new Writer(importId);
	}

	public Optional<String> findSource(UUID importId) {
		return jdbc.queryForList("SELECT source FROM public.housing_import WHERE id = ?", String.class, importId).stream().findFirst();
	}

	public boolean isActive(UUID importId) {
		return Boolean.TRUE.equals(jdbc.queryForObject("""
				SELECT EXISTS (SELECT 1 FROM public.housing_snapshot_import i JOIN public.housing_snapshot s ON s.id = i.snapshot_id
					WHERE s.active AND i.import_id = ?)
				""", Boolean.class, importId));
	}

	/** Nouvelle version active : les imports de la version précédente, sauf pour cette source. */
	public void activateNewSnapshot(UUID importId, String source) {
		UUID snapshotId = UUID.randomUUID();
		Timestamp now = Timestamp.from(Instant.now());
		UUID previousId = jdbc.queryForList("SELECT id FROM public.housing_snapshot WHERE active", UUID.class)
				.stream().findFirst().orElse(null);
		jdbc.update("UPDATE public.housing_snapshot SET active = false WHERE active");
		jdbc.update("INSERT INTO public.housing_snapshot (id, previous_id, created_at, activated_at, active) VALUES (?, ?, ?, ?, true)",
				snapshotId, previousId, now, now);
		jdbc.update("""
				INSERT INTO public.housing_snapshot_import (snapshot_id, source, import_id)
				SELECT ?, source, import_id FROM public.housing_snapshot_import WHERE snapshot_id = ? AND source <> ?
				""", snapshotId, previousId, source);
		jdbc.update("INSERT INTO public.housing_snapshot_import (snapshot_id, source, import_id) VALUES (?, ?, ?)",
				snapshotId, source, importId);
	}

	/** @return false s'il n'y a pas de version avant la version active */
	public boolean activatePreviousSnapshot() {
		List<UUID> previous = jdbc.queryForList(
				"SELECT previous_id FROM public.housing_snapshot WHERE active AND previous_id IS NOT NULL", UUID.class);
		if (previous.isEmpty()) {
			return false;
		}
		// En deux requêtes : l'index unique refuserait deux versions actives, même un instant
		jdbc.update("UPDATE public.housing_snapshot SET active = false WHERE active");
		jdbc.update("UPDATE public.housing_snapshot SET active = true, activated_at = ? WHERE id = ?",
				Timestamp.from(Instant.now()), previous.getFirst());
		return true;
	}

	public List<HousingImportSummary> list() {
		return jdbc.query("""
				SELECT i.*, EXISTS (SELECT 1 FROM public.housing_snapshot_import si JOIN public.housing_snapshot s ON s.id = si.snapshot_id
					WHERE s.active AND si.import_id = i.id) AS active
				FROM public.housing_import i
				ORDER BY i.loaded_at DESC
				""", (row, index) -> new HousingImportSummary(row.getObject("id", UUID.class), row.getString("source"),
				row.getString("vintage"), row.getString("perimeter"), row.getTimestamp("loaded_at").toInstant(),
				row.getInt("group_count"), row.getLong("housing_count"), row.getInt("reject_count"), row.getBoolean("active")));
	}

	/**
	 * Garde la version active et la précédente, avec leurs imports, ainsi que les imports plus récents que la version
	 * active (chargés mais pas encore activés). Sans version active, ne supprime rien.
	 */
	public int purge() {
		jdbc.update("""
				DELETE FROM public.housing_snapshot
				WHERE NOT active
				AND id NOT IN (SELECT previous_id FROM public.housing_snapshot WHERE active AND previous_id IS NOT NULL)
				AND EXISTS (SELECT 1 FROM public.housing_snapshot WHERE active)
				""");
		return jdbc.update("""
				DELETE FROM public.housing_import i
				WHERE NOT EXISTS (SELECT 1 FROM public.housing_snapshot_import si WHERE si.import_id = i.id)
				AND i.loaded_at < (SELECT created_at FROM public.housing_snapshot WHERE active)
				""");
	}

	/** Écrit les lignes par lots ; {@link #flush} écrit les derniers. */
	public final class Writer implements IHousingImportSink {
		private final UUID importId;
		private final List<Object[]> groups = new ArrayList<>();
		private final List<Object[]> addresses = new ArrayList<>();
		private final List<Object[]> groupAddresses = new ArrayList<>();
		private final List<Object[]> addressMatches = new ArrayList<>();
		private final List<Object[]> constructions = new ArrayList<>();
		private final List<Object[]> constructionIgn = new ArrayList<>();
		private final List<Object[]> constructionAddresses = new ArrayList<>();
		private final List<Object[]> observations = new ArrayList<>();
		private final List<Object[]> rejects = new ArrayList<>();
		private int rejectPosition;

		private Writer(UUID importId) {
			this.importId = importId;
		}

		@Override
		public void group(HousingGroupRow row) {
			groups.add(new Object[]{importId, row.groupId(), row.inseeCode(), row.housingCount(), row.hasLandRecord(),
					row.landUsage(), row.mainUsage(), row.fictiveGeometry(), row.validGeometry(), row.wkt()});
			flushIfFull(groups, this::flushGroups);
		}

		@Override
		public void address(HousingAddressRow row) {
			addresses.add(new Object[]{importId, row.banKey(), row.inseeCode(), row.label(), row.wkt()});
			String matchLabel = AddressLabels.normalize(row.label());
			if (matchLabel != null && row.inseeCode() != null) {
				addressMatches.add(new Object[]{importId, row.banKey(), row.inseeCode(), matchLabel});
			}
			flushIfFull(addresses, this::flushAddresses);
		}

		@Override
		public void groupAddress(HousingGroupAddressRow row) {
			groupAddresses.add(new Object[]{importId, row.groupId(), row.banKey(), row.origin(), row.reliability()});
			flushIfFull(groupAddresses, this::flushGroupAddresses);
		}

		@Override
		public void construction(HousingConstructionRow row) {
			constructions.add(new Object[]{importId, row.constructionId(), row.groupId(), row.fictiveGeometry(), row.wkt(),
					row.height(), row.fictiveHeight()});
			flushIfFull(constructions, this::flushConstructions);
		}

		@Override
		public void constructionIgn(HousingConstructionLinkRow row) {
			constructionIgn.add(new Object[]{importId, row.constructionId(), row.key(), row.shared()});
			flushIfFull(constructionIgn, this::flushConstructionLinks);
		}

		@Override
		public void constructionAddress(HousingConstructionLinkRow row) {
			constructionAddresses.add(new Object[]{importId, row.constructionId(), row.key()});
			flushIfFull(constructionAddresses, this::flushConstructionLinks);
		}

		@Override
		public void observation(HousingObservationRow row) {
			observations.add(new Object[]{importId, row.key(), row.period(), row.inseeCode(), row.banKey(), row.label(),
					AddressLabels.normalize(row.label()), row.housingCount(), row.quality()});
			flushIfFull(observations, this::flushObservations);
		}

		@Override
		public void reject(HousingRejectRow row) {
			rejects.add(new Object[]{importId, ++rejectPosition, row.fileName(), row.line(), row.key(), row.reason()});
			flushIfFull(rejects, this::flushRejects);
		}

		public void flush() {
			flushGroups();
			flushAddresses();
			flushGroupAddresses();
			flushConstructionLinks();
			flushObservations();
			flushRejects();
		}

		private void flushIfFull(List<Object[]> rows, Runnable flush) {
			if (rows.size() >= BATCH_SIZE) {
				flush.run();
			}
		}

		private void flushGroups() {
			write(groups, """
					INSERT INTO public.housing_group (import_id, group_id, insee_code, housing_count, has_land_record, land_usage,
						main_usage, fictive_geometry, valid_geometry, geom)
					VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ST_Multi(ST_GeomFromText(?, 2154)))
					""");
		}

		private void flushAddresses() {
			write(addresses, """
					INSERT INTO public.housing_address (import_id, ban_key, insee_code, label, geom)
					VALUES (?, ?, ?, ?, ST_GeomFromText(?, 2154))
					""");
			write(addressMatches, "INSERT INTO public.housing_address_match (import_id, ban_key, insee_code, match_label) VALUES (?, ?, ?, ?)");
		}

		private void flushGroupAddresses() {
			// Les groupes d'abord : clé étrangère
			flushGroups();
			write(groupAddresses, """
					INSERT INTO public.housing_group_address (import_id, group_id, ban_key, origin, reliability)
					VALUES (?, ?, ?, ?, ?)
					""");
		}

		private void flushConstructions() {
			flushGroups();
			write(constructions, """
					INSERT INTO public.housing_construction (import_id, construction_id, group_id, fictive_geometry, geom,
						height, fictive_height)
					VALUES (?, ?, ?, ?, ST_Multi(ST_GeomFromText(?, 2154)), ?, ?)
					""");
		}

		private void flushConstructionLinks() {
			flushConstructions();
			write(constructionIgn, "INSERT INTO public.housing_construction_ign (import_id, construction_id, cleabs, shared) VALUES (?, ?, ?, ?)");
			write(constructionAddresses, "INSERT INTO public.housing_construction_address (import_id, construction_id, ban_key) VALUES (?, ?, ?)");
		}

		private void flushObservations() {
			write(observations, """
					INSERT INTO public.housing_observation (import_id, source_key, period, insee_code, ban_key, label, match_label,
						housing_count, quality)
					VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
					""");
		}

		private void flushRejects() {
			write(rejects, """
					INSERT INTO public.housing_import_reject (import_id, position, file_name, line_number, record_key, reason)
					VALUES (?, ?, ?, ?, ?, ?)
					""");
		}

		private void write(List<Object[]> rows, String sql) {
			if (!rows.isEmpty()) {
				jdbc.batchUpdate(sql, rows);
				rows.clear();
			}
		}
	}
}
