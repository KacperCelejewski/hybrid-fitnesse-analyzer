package org.example.training;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Validator;
import org.example.analytics.AnalyticsClient;
import org.example.training.dto.CreateSessionRequest;
import org.example.training.dto.SessionResponse;
import org.example.user.User;
import org.example.user.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.stream.Collectors;

@Service
public class TrainingSessionService {

    private static final Set<String> EDITABLE_FIELDS = Set.of(
            "date", "type", "durationMin", "rpe", "avgHr", "distanceKm", "sets", "notes", "exercises");

    private static final Set<String> IMPORTED_EDITABLE_FIELDS = Set.of("rpe", "notes");

    private final TrainingSessionRepository sessionRepository;
    private final ImportedActivityRepository importedActivities;
    private final long refetchWindowDays;
    private final UserRepository userRepository;
    private final AnalyticsClient analyticsClient;
    private final ObjectMapper objectMapper;
    private final Validator validator;

    public TrainingSessionService(TrainingSessionRepository sessionRepository,
                                  ImportedActivityRepository importedActivities,
                                  @Value("${loadpace.garmin.window-days:7}") long refetchWindowDays,
                                  UserRepository userRepository,
                                  AnalyticsClient analyticsClient,
                                  ObjectMapper objectMapper,
                                  Validator validator) {
        this.sessionRepository = sessionRepository;
        this.importedActivities = importedActivities;
        this.refetchWindowDays = refetchWindowDays;
        this.userRepository = userRepository;
        this.analyticsClient = analyticsClient;
        this.objectMapper = objectMapper;
        this.validator = validator;
    }

    @Transactional
    public SessionResponse create(String email, CreateSessionRequest request) {
        User user = requireUser(email);
        validateSessionDetails(request);

        AnalyticsClient.LoadMetrics load = analyticsClient.estimate(
                request.type(), request.durationMin(), request.rpe(), request.avgHr(), user);

        TrainingSession session = new TrainingSession();
        session.setUser(user);
        applyDetails(session, request);
        session.setLoadMetrics(load.srpeAu(), load.trimpAu());

        return SessionResponse.from(sessionRepository.save(session));
    }

    @Transactional
    public SessionResponse update(String email, Long id, ObjectNode changes) {
        User user = requireUser(email);
        TrainingSession session = sessionRepository.findOwnedSessionForUpdate(id, user)
                .orElseThrow(SessionNotFoundException::new);
        if (session.isImported()) {
            changes.fieldNames().forEachRemaining(field -> {
                if (!IMPORTED_EDITABLE_FIELDS.contains(field)) {
                    throw new IllegalArgumentException("Imported sessions only allow RPE and notes to be edited");
                }
            });
        }
        CreateSessionRequest request = mergeChanges(session, changes);
        validateSessionDetails(request);

        if (session.getType() != request.type()
                || !Objects.equals(session.getDurationMin(), request.durationMin())
                || !Objects.equals(session.getRpe(), request.rpe())
                || !Objects.equals(session.getAvgHr(), request.avgHr())) {
            AnalyticsClient.LoadMetrics load = analyticsClient.estimate(
                    request.type(), request.durationMin(), request.rpe(), request.avgHr(), user);
            session.setLoadMetrics(load.srpeAu(), load.trimpAu());
        }

        applyDetails(session, request);
        return SessionResponse.from(session);
    }

    private CreateSessionRequest mergeChanges(TrainingSession session, ObjectNode changes) {
        changes.fieldNames().forEachRemaining(field -> {
            if (!EDITABLE_FIELDS.contains(field)) {
                throw new IllegalArgumentException("Unsupported session update field");
            }
        });

        ObjectNode merged = objectMapper.valueToTree(new CreateSessionRequest(
                session.getDate(), session.getType(), session.getDurationMin(), session.getRpe(),
                session.getAvgHr(), session.getDistanceKm(), session.getSets(), session.getNotes(),
                session.getExercises()));
        if (changes.hasNonNull("type") && !session.getType().name().equals(changes.get("type").asText())) {
            if (session.getType() == SportType.STRENGTH) {
                merged.remove(List.of("sets", "exercises"));
            } else if ("STRENGTH".equals(changes.get("type").asText())) {
                merged.remove(List.of("avgHr", "distanceKm"));
            }
        }
        if (changes.has("exercises") && !changes.has("sets")) {
            merged.remove("sets");
        }
        merged.setAll(changes);

        CreateSessionRequest request;
        try {
            request = objectMapper.readerFor(CreateSessionRequest.class)
                    .with(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
                    .without(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
                    .readValue(merged.traverse(objectMapper));
        } catch (IOException ex) {
            throw new IllegalArgumentException("Invalid session update fields", ex);
        }

        String errors = validator.validate(request).stream()
                .map(violation -> violation.getPropertyPath() + ": " + violation.getMessage())
                .sorted()
                .collect(Collectors.joining("; "));
        if (!errors.isEmpty()) {
            throw new IllegalArgumentException(errors);
        }
        return request;
    }

    private void validateSessionDetails(CreateSessionRequest request) {
        if (request.distanceKm() != null && !Double.isFinite(request.distanceKm())) {
            throw new IllegalArgumentException("Distance must be finite");
        }
        if (request.type() != SportType.STRENGTH && request.exercises() != null && !request.exercises().isEmpty()) {
            throw new IllegalArgumentException("Exercises can only be saved with strength training");
        }
    }

    private void applyDetails(TrainingSession session, CreateSessionRequest request) {
        session.setDate(request.date());
        session.setType(request.type());
        session.setDurationMin(request.durationMin());
        session.setRpe(request.rpe());
        session.setAvgHr(request.avgHr());
        session.setDistanceKm(request.distanceKm());
        List<StrengthExercise> exercises = request.exercises();
        session.setExercises(exercises == null || exercises.isEmpty() ? null : exercises);
        Integer sets = request.sets();
        if (exercises != null && !exercises.isEmpty()) {
            sets = exercises.stream().mapToInt(exercise -> exercise.sets().size()).sum();
        }
        session.setSets(sets);
        session.setNotes(request.notes());
    }

    @Transactional(readOnly = true)
    public List<SessionResponse> list(String email) {
        User user = requireUser(email);
        return sessionRepository.findByUserOrderByDateDescIdDesc(user)
                .stream()
                .map(SessionResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public SessionResponse get(String email, Long id) {
        User user = requireUser(email);
        return sessionRepository.findByIdAndUser(id, user)
                .map(SessionResponse::from)
                .orElseThrow(SessionNotFoundException::new);
    }

    @Transactional
    public void delete(String email, Long id) {
        User user = requireUser(email);
        TrainingSession session = sessionRepository.findByIdAndUser(id, user)
                .orElseThrow(SessionNotFoundException::new);
        if (session.isImported() && session.getExternalActivityId() != null) {
            importedActivities.findByUserIdAndSourceAndExternalActivityId(
                    user.getId(), session.getSource(), session.getExternalActivityId())
                    .ifPresent(marker -> {
                        Instant now = Instant.now();
                        Instant windowEnd = session.getStartedAt() == null ? now
                                : session.getStartedAt().plus(Duration.ofDays(refetchWindowDays));
                        marker.markDeleted(now, (windowEnd.isAfter(now) ? windowEnd : now).plus(Duration.ofDays(1)));
                    });
        }
        sessionRepository.delete(session);
    }

    private User requireUser(String email) {
        return userRepository.findByEmail(email)
                .orElseThrow(() -> new UsernameNotFoundException("User not found: " + email));
    }

    public static class SessionNotFoundException extends RuntimeException {
        public SessionNotFoundException() {
            super("Training session not found");
        }
    }
}
