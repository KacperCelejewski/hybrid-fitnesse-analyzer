package org.example.training;

import org.example.user.User;
import org.example.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;

/** Imported sessions receive load metrics when the owner adds RPE. */
@Service
public class ImportedSessionService {

    public record ImportedActivityData(
            String externalActivityId, SportType type, Instant startedAt, LocalDate date,
            int durationSeconds, int durationMin, Double distanceKm, Integer avgHr) {
    }

    public enum ImportOutcome { CREATED, KNOWN }

    private final TrainingSessionRepository sessions;
    private final ImportedActivityRepository registry;
    private final UserRepository users;

    public ImportedSessionService(TrainingSessionRepository sessions, ImportedActivityRepository registry,
                                  UserRepository users) {
        this.sessions = sessions;
        this.registry = registry;
        this.users = users;
    }

    /** The registry's unique key prevents concurrent duplicate imports. */
    @Transactional
    public ImportOutcome accept(Long userId, SessionSource source, ImportedActivityData data) {
        if (registry.existsByUserIdAndSourceAndExternalActivityId(userId, source, data.externalActivityId())) {
            return ImportOutcome.KNOWN;
        }
        User user = users.getReferenceById(userId);
        registry.saveAndFlush(new ImportedActivity(userId, source, data.externalActivityId()));

        TrainingSession session = new TrainingSession();
        session.setUser(user);
        session.setDate(data.date());
        session.setType(data.type());
        session.setDurationMin(data.durationMin());
        session.setDistanceKm(data.distanceKm());
        session.setAvgHr(data.avgHr());
        session.setImportOrigin(source, data.externalActivityId(), data.startedAt(), data.durationSeconds());
        sessions.saveAndFlush(session);
        return ImportOutcome.CREATED;
    }

    @Transactional
    public int purgeExpiredMarkers(Instant now) {
        return registry.purgeExpired(now);
    }
}
