package org.example.training;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.Instant;

/** Keeps deleted imports deduplicated during the provider lookback window. */
@Entity
@Table(name = "imported_activities", indexes = @Index(
        name = "ux_imported_activities_key", columnList = "user_id, source, external_activity_id", unique = true))
public class ImportedActivity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SessionSource source;

    @Column(name = "external_activity_id", nullable = false, length = 64)
    private String externalActivityId;

    @Column(name = "deleted_at")
    private Instant deletedAt;

    @Column(name = "purge_after")
    private Instant purgeAfter;

    protected ImportedActivity() {
        // for JPA
    }

    public ImportedActivity(Long userId, SessionSource source, String externalActivityId) {
        this.userId = userId;
        this.source = source;
        this.externalActivityId = externalActivityId;
    }

    public void markDeleted(Instant deletedAt, Instant purgeAfter) {
        this.deletedAt = deletedAt;
        this.purgeAfter = purgeAfter;
    }

    public Instant getDeletedAt() {
        return deletedAt;
    }
}
