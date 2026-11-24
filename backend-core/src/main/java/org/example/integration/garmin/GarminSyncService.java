package org.example.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import org.example.training.ImportedSessionService;
import org.example.training.ImportedSessionService.ImportOutcome;
import org.example.training.SessionSource;
import org.example.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/** Manual and scheduled syncs share a single lock. */
@Service
public class GarminSyncService {

    private static final Logger log = LoggerFactory.getLogger(GarminSyncService.class);
    private static final Duration TOKEN_MARGIN = Duration.ofMinutes(5);

    public enum State { DISABLED, IDLE, RUNNING, SUCCESS, PARTIAL, ERROR }

    public record RunSummary(int created, int known, int unsupported, int invalid, boolean truncated) {
    }

    public record Status(State state, Instant lastAttemptAt, Instant lastSuccessAt, RunSummary lastRun,
                         String problemCode, Instant nextAttemptAt) {
    }

    public enum TriggerResult { ACCEPTED, BUSY, DISABLED, PAUSED, RATE_LIMITED }

    private final GarminProperties properties;
    private final GarminClient client;
    private final ImportedSessionService importer;
    private final UserRepository users;
    private final Clock clock;
    private final AtomicBoolean running = new AtomicBoolean(false);
    private final ExecutorService executor = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "garmin-sync");
        thread.setDaemon(true);
        return thread;
    });

    private volatile Status status;
    private volatile boolean authPaused;
    private volatile String token;
    private volatile Instant tokenExpiresAt = Instant.MIN;
    private volatile Instant retryNotBefore;
    private volatile Instant lastAttemptAt;
    private volatile Instant lastSuccessAt;

    public GarminSyncService(GarminProperties properties, GarminClient client, ImportedSessionService importer,
                             UserRepository users, Clock clock) {
        this.properties = properties;
        this.client = client;
        this.importer = importer;
        this.users = users;
        this.clock = clock;
        String problem = properties.isEnabled() ? properties.configurationProblem() : null;
        this.status = !properties.isEnabled() ? new Status(State.DISABLED, null, null, null, null, null)
                : problem != null ? new Status(State.ERROR, null, null, null, problem, null)
                : new Status(State.IDLE, null, null, null, null, null);
        this.authPaused = problem != null;
        if (problem != null) {
            log.warn("Garmin import disabled by configuration problem: {}", problem);
        }
    }

    public Long ownerUserId() {
        return properties.getOwnerUserId();
    }

    public Status status() {
        return status;
    }

    @Scheduled(initialDelayString = "${loadpace.garmin.initial-delay:PT1M}",
            fixedDelayString = "${loadpace.garmin.poll-interval:PT15M}")
    void scheduledRun() {
        runScheduled();
    }

    /** Returns false when no sync starts. */
    boolean runScheduled() {
        if (!canStart() || !running.compareAndSet(false, true)) {
            return false;
        }
        runCycle();
        return true;
    }

    public TriggerResult requestSync() {
        if (!properties.isEnabled()) {
            return TriggerResult.DISABLED;
        }
        if (authPaused) {
            return TriggerResult.PAUSED;
        }
        Instant notBefore = retryNotBefore;
        if (notBefore != null && clock.instant().isBefore(notBefore)) {
            return TriggerResult.RATE_LIMITED;
        }
        if (!running.compareAndSet(false, true)) {
            return TriggerResult.BUSY;
        }
        executor.execute(this::runCycle);
        return TriggerResult.ACCEPTED;
    }

    private boolean canStart() {
        if (!properties.isEnabled() || authPaused) {
            return false;
        }
        Instant notBefore = retryNotBefore;
        return notBefore == null || !clock.instant().isBefore(notBefore);
    }

    private void runCycle() {
        Instant started = clock.instant();
        lastAttemptAt = started;
        status = new Status(State.RUNNING, started, lastSuccessAt, status.lastRun(), null, null);
        try {
            status = execute(started);
        } catch (RuntimeException ex) {
            log.warn("Garmin sync failed: INTERNAL_ERROR");
            status = new Status(State.ERROR, started, lastSuccessAt, null, "INTERNAL_ERROR", null);
        } finally {
            running.set(false);
        }
        log.info("Garmin sync finished: state={} problem={}", status.state(), status.problemCode());
    }

    private Status execute(Instant started) {
        if (properties.configurationProblem() != null || !users.existsById(properties.getOwnerUserId())) {
            authPaused = true;
            return new Status(State.ERROR, started, lastSuccessAt, null, "CONFIGURATION", null);
        }
        importer.purgeExpiredMarkers(started);

        ZoneId zone = ZoneId.of(properties.getZone());
        Instant windowStart = started.minus(Duration.ofDays(properties.getWindowDays()));
        int created = 0;
        int known = 0;
        int unsupported = 0;
        int invalid = 0;
        boolean truncated = false;
        boolean progressed = false;
        String problem = null;
        Instant nextAttempt = null;

        try {
            boolean refreshed = false;
            boolean reachedWindowEnd = false;
            for (int page = 0; page < properties.getMaxPages() && !reachedWindowEnd; page++) {
                List<JsonNode> items;
                while (true) {
                    String accessToken = currentToken();
                    try {
                        items = client.fetchActivities(accessToken, page * properties.getPageSize(),
                                properties.getPageSize());
                        break;
                    } catch (GarminException ex) {
                        if (ex.code() != GarminException.Code.UNAUTHORIZED || refreshed) {
                            throw ex;
                        }
                        refreshed = true;
                        token = null;
                    }
                }
                progressed = true;
                for (JsonNode item : items) {
                    GarminActivityMapper.Result result = GarminActivityMapper.map(item, zone);
                    if (result instanceof GarminActivityMapper.Skipped skipped) {
                        if (skipped.unsupported()) {
                            unsupported++;
                        } else {
                            invalid++;
                        }
                    } else if (result instanceof GarminActivityMapper.Mapped mapped) {
                        if (mapped.startedAt().isBefore(windowStart)) {
                            reachedWindowEnd = true;
                            continue;
                        }
                        switch (store(mapped)) {
                            case CREATED -> created++;
                            case KNOWN -> known++;
                            case null -> invalid++;
                        }
                    }
                }
                if (items.size() < properties.getPageSize()) {
                    reachedWindowEnd = true;
                }
                if (!reachedWindowEnd && page == properties.getMaxPages() - 1) {
                    truncated = true;
                }
            }
        } catch (GarminException ex) {
            problem = ex.code().name();
            switch (ex.code()) {
                case UNAUTHORIZED -> authPaused = true;
                case RATE_LIMITED -> {
                    if (ex.retryAfter() != null) {
                        nextAttempt = started.plus(ex.retryAfter());
                        retryNotBefore = nextAttempt;
                    }
                }
                default -> { }
            }
        }

        RunSummary summary = new RunSummary(created, known, unsupported, invalid, truncated);
        if (problem != null) {
            return new Status(progressed ? State.PARTIAL : State.ERROR, started, lastSuccessAt, summary,
                    problem, nextAttempt);
        }
        retryNotBefore = null;
        if (truncated || invalid > 0) {
            return new Status(State.PARTIAL, started, lastSuccessAt, summary, truncated ? "PAGE_LIMIT" : "INVALID_RECORDS", null);
        }
        lastSuccessAt = started;
        return new Status(State.SUCCESS, started, started, summary, null, null);
    }

    /** Returns null when this record cannot be stored. */
    private ImportOutcome store(GarminActivityMapper.Mapped mapped) {
        try {
            return importer.accept(properties.getOwnerUserId(), SessionSource.GARMIN_CONNECT, mapped.data());
        } catch (DataIntegrityViolationException ex) {
            return ImportOutcome.KNOWN;
        } catch (RuntimeException ex) {
            return null;
        }
    }

    private String currentToken() {
        Instant now = clock.instant();
        String cached = token;
        if (cached != null && now.plus(TOKEN_MARGIN).isBefore(tokenExpiresAt)) {
            return cached;
        }
        GarminClient.AccessToken fresh = client.exchangeToken(properties.getApiKey());
        token = fresh.value();
        tokenExpiresAt = now.plus(fresh.validFor());
        return fresh.value();
    }
}
