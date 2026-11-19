package org.example.integration.garmin;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.example.analytics.AnalyticsClient;
import org.example.integration.garmin.FakeGarminServer.Reply;
import org.example.integration.garmin.GarminSyncService.State;
import org.example.training.ImportedSessionService;
import org.example.training.SessionSource;
import org.example.training.TrainingSession;
import org.example.training.TrainingSessionRepository;
import org.example.user.User;
import org.example.user.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.verifyNoInteractions;

@SpringBootTest
class GarminSyncServiceTest {

    private static final Instant NOW = Instant.parse("2026-11-22T10:00:00Z");

    @Autowired UserRepository users;
    @Autowired TrainingSessionRepository sessions;
    @Autowired ImportedSessionService importer;
    @Autowired ObjectMapper objectMapper;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean AnalyticsClient analytics;

    private FakeGarminServer server;
    private MutableClock clock;
    private GarminProperties props;
    private User owner;
    private ListAppender<ILoggingEvent> logs;

    @BeforeEach
    void setUp() throws Exception {
        server = new FakeGarminServer();
        clock = new MutableClock(NOW);
        owner = users.save(new User("garmin-" + UUID.randomUUID() + "@loadpace.dev", "hash", "Owner"));
        props = props(server.baseUrl());
        props.setOwnerUserId(owner.getId());
        logs = new ListAppender<>();
        logs.start();
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).addAppender(logs);
    }

    @AfterEach
    void tearDown() {
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).detachAppender(logs);
        server.close();
    }

    private GarminProperties props(String baseUrl) {
        GarminProperties p = new GarminProperties();
        p.setEnabled(true);
        p.setApiKey(FakeGarminServer.FAKE_KEY);
        p.setBaseUrl(baseUrl);
        p.setTokenPath("/token");
        p.setActivitiesPath("/activities");
        p.setAllowCustomHost(true);
        p.setRequestTimeout(Duration.ofMillis(800));
        return p;
    }

    private GarminSyncService service() {
        return new GarminSyncService(props, new GarminClient(props, objectMapper), importer, users, clock);
    }

    private void listReturns(String... activities) {
        String body = "[" + String.join(",", activities) + "]";
        server.listReply = call -> Reply.ok(body);
    }

    private static final String RUN = FakeGarminServer.activity(
            "21234567890123456", "running", "2026-11-21 23:40:00", 1832.4, 5234.0, 152);

    private List<TrainingSession> ownerSessions() {
        return sessions.findByUserOrderByDateDescIdDesc(owner);
    }

    @Test
    void importsRunWithoutAnalyticsAndKeepsIdAndTimes() {
        listReturns(RUN);
        GarminSyncService service = service();

        assertTrue(service.runScheduled());

        assertEquals(State.SUCCESS, service.status().state());
        assertEquals(1, service.status().lastRun().created());
        TrainingSession s = ownerSessions().getFirst();
        assertEquals(SessionSource.GARMIN_CONNECT, s.getSource());
        assertEquals("21234567890123456", s.getExternalActivityId());
        assertEquals(LocalDate.parse("2026-11-22"), s.getDate());
        assertEquals(Instant.parse("2026-11-21T23:40:00Z"), s.getStartedAt());
        assertEquals(1832, s.getDurationSeconds());
        assertEquals(31, s.getDurationMin());
        assertEquals(5.23, s.getDistanceKm());
        assertEquals(152, s.getAvgHr());
        assertNull(s.getRpe());
        assertNull(s.getSrpeAu());
        assertNull(s.getLoadMethod());
        verifyNoInteractions(analytics);
        assertEquals("Bearer " + FakeGarminServer.FAKE_TOKEN, server.listAuthHeaders.getFirst());
        assertEquals("ApiKey " + FakeGarminServer.FAKE_KEY, server.tokenAuthHeaders.getFirst());
    }

    @Test
    void repeatedRunsDoNotDuplicateAndSkipUnsupportedAndBrokenRecords() {
        listReturns(RUN,
                FakeGarminServer.activity("2", "cycling", "2026-11-21 08:00:00", 600, null, null),
                "{\"activityId\":3,\"startTimeGMT\":\"garbage\",\"duration\":10}");
        GarminSyncService service = service();
        service.runScheduled();
        service.runScheduled();

        assertEquals(1, ownerSessions().size());
        GarminSyncService.RunSummary run = service.status().lastRun();
        assertEquals(0, run.created());
        assertEquals(1, run.known());
        assertEquals(1, run.unsupported());
        assertEquals(1, run.invalid());
        assertEquals(State.PARTIAL, service.status().state());
        assertEquals("INVALID_RECORDS", service.status().problemCode());
    }

    @Test
    void optionalOutOfRangeFieldsBecomeEmpty() {
        listReturns(FakeGarminServer.activity("5", "running", "2026-11-21 08:00:00", 20, -1.0, 400));
        service().runScheduled();
        TrainingSession s = ownerSessions().getFirst();
        assertEquals(1, s.getDurationMin());
        assertEquals(20, s.getDurationSeconds());
        assertNull(s.getDistanceKm());
        assertNull(s.getAvgHr());
    }

    @Test
    void concurrentAcceptanceOfSameActivityStoresOneSession() throws Exception {
        GarminActivityMapper.Mapped mapped = (GarminActivityMapper.Mapped) GarminActivityMapper.map(
                objectMapper.readTree(RUN), java.time.ZoneId.of("Europe/Warsaw"));
        ExecutorService pool = Executors.newFixedThreadPool(6);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<Object>> results = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            results.add(pool.submit(() -> {
                go.await();
                try {
                    return importer.accept(owner.getId(), SessionSource.GARMIN_CONNECT, mapped.data());
                } catch (org.springframework.dao.DataIntegrityViolationException ex) {
                    return "duplicate";
                }
            }));
        }
        go.countDown();
        for (Future<Object> f : results) {
            f.get(10, TimeUnit.SECONDS);
        }
        pool.shutdown();
        assertEquals(1, ownerSessions().size());
        assertEquals(1, jdbc.queryForObject(
                "select count(*) from imported_activities where user_id = ?", Integer.class, owner.getId()));
    }

    @Test
    void missingKeyOrDisabledFlagBlocksAnyRequest() {
        props.setApiKey("");
        GarminSyncService blocked = service();
        assertFalse(blocked.runScheduled());
        assertEquals(State.ERROR, blocked.status().state());
        assertEquals("MISSING_API_KEY", blocked.status().problemCode());
        assertEquals(GarminSyncService.TriggerResult.PAUSED, blocked.requestSync());

        props.setApiKey(FakeGarminServer.FAKE_KEY);
        props.setEnabled(false);
        GarminSyncService disabled = service();
        assertEquals(State.DISABLED, disabled.status().state());
        assertFalse(disabled.runScheduled());
        assertEquals(GarminSyncService.TriggerResult.DISABLED, disabled.requestSync());

        props.setEnabled(true);
        props.setOwnerUserId(null);
        assertEquals("MISSING_OWNER", service().status().problemCode());
        props.setOwnerUserId(owner.getId());
        props.setBaseUrl("https://evil.example.com");
        props.setAllowCustomHost(false);
        assertEquals("UNOFFICIAL_HOST", service().status().problemCode());

        assertEquals(0, server.tokenCalls.get());
        assertEquals(0, server.listCalls.get());
    }

    @Test
    void unknownOwnerAccountIsConfigurationError() {
        props.setOwnerUserId(-42L);
        GarminSyncService service = service();
        service.runScheduled();
        assertEquals("CONFIGURATION", service.status().problemCode());
        assertEquals(0, server.listCalls.get());
    }

    @Test
    void keyAndTokenNeverAppearInStatusLogsOrErrors() throws Exception {
        listReturns(RUN);
        GarminSyncService service = service();
        service.runScheduled();
        server.listReply = call -> Reply.status(500);
        service.runScheduled();
        server.tokenReply = call -> Reply.status(401);
        service.runScheduled();

        String everything = objectMapper.writeValueAsString(service.status()) + logs.list.stream()
                .map(e -> e.getFormattedMessage() + e.getThrowableProxy()).reduce("", String::concat);
        assertFalse(everything.contains(FakeGarminServer.FAKE_KEY));
        assertFalse(everything.contains(FakeGarminServer.FAKE_TOKEN));
        assertFalse(everything.contains("21234567890123456"));
    }

    @Test
    void unauthorizedRenewsTokenOnceThenSucceeds() {
        AtomicInteger tokens = new AtomicInteger();
        server.tokenReply = call -> Reply.ok("{\"access_token\":\"FAKE-TOKEN-" + tokens.incrementAndGet() + "\"}");
        server.listReply = call -> call == 1 ? Reply.status(401) : Reply.ok("[" + RUN + "]");
        GarminSyncService service = service();
        service.runScheduled();

        assertEquals(State.SUCCESS, service.status().state());
        assertEquals(2, server.tokenCalls.get());
        assertEquals(List.of("Bearer FAKE-TOKEN-1", "Bearer FAKE-TOKEN-2"), server.listAuthHeaders);
    }

    @Test
    void persistentUnauthorizedPausesFurtherAttempts() {
        server.listReply = call -> Reply.status(401);
        GarminSyncService service = service();
        service.runScheduled();

        assertEquals(State.ERROR, service.status().state());
        assertEquals("UNAUTHORIZED", service.status().problemCode());
        assertEquals(2, server.listCalls.get());
        assertEquals(2, server.tokenCalls.get());
        assertFalse(service.runScheduled());
        assertEquals(GarminSyncService.TriggerResult.PAUSED, service.requestSync());
        assertEquals(2, server.listCalls.get());
    }

    @Test
    void rejectedKeyExchangePausesWithoutRetryLoop() {
        server.tokenReply = call -> Reply.status(403);
        GarminSyncService service = service();
        service.runScheduled();
        assertEquals("UNAUTHORIZED", service.status().problemCode());
        assertEquals(1, server.tokenCalls.get());
        assertEquals(0, server.listCalls.get());
    }

    @Test
    void rateLimitHonoursRetryAfterForScheduledAndManualRuns() {
        server.listReply = call -> new Reply(429, "{}", "120", 0, null);
        GarminSyncService service = service();
        service.runScheduled();

        assertEquals("RATE_LIMITED", service.status().problemCode());
        assertEquals(NOW.plusSeconds(120), service.status().nextAttemptAt());
        assertEquals(GarminSyncService.TriggerResult.RATE_LIMITED, service.requestSync());
        assertFalse(service.runScheduled());
        assertEquals(1, server.listCalls.get());

        clock.advance(Duration.ofSeconds(121));
        listReturns();
        assertTrue(service.runScheduled());
        assertEquals(State.SUCCESS, service.status().state());
    }

    @Test
    void serverErrorsAndTimeoutsWaitForNextCycle() {
        server.listReply = call -> Reply.status(503);
        GarminSyncService service = service();
        service.runScheduled();
        assertEquals("UPSTREAM_ERROR", service.status().problemCode());

        server.listReply = call -> new Reply(200, "[]", null, 2_000, null);
        service.runScheduled();
        assertEquals("TIMEOUT", service.status().problemCode());

        listReturns(RUN);
        assertTrue(service.runScheduled());
        assertEquals(State.SUCCESS, service.status().state());
        assertEquals(1, ownerSessions().size());
    }

    @Test
    void pageLimitGivesPartialStatusAndStopsAtThreePages() {
        props.setPageSize(2);
        AtomicInteger id = new AtomicInteger(100);
        server.listReply = call -> Reply.ok("[" + FakeGarminServer.activity(String.valueOf(id.incrementAndGet()),
                "running", "2026-11-21 10:00:00", 600, null, null) + ","
                + FakeGarminServer.activity(String.valueOf(id.incrementAndGet()),
                "running", "2026-11-21 11:00:00", 600, null, null) + "]");
        GarminSyncService service = service();
        service.runScheduled();

        assertEquals(State.PARTIAL, service.status().state());
        assertEquals("PAGE_LIMIT", service.status().problemCode());
        assertTrue(service.status().lastRun().truncated());
        assertEquals(3, server.listCalls.get());
        assertEquals(List.of("start=0&limit=2", "start=2&limit=2", "start=4&limit=2"), server.listQueries);
        assertEquals(6, ownerSessions().size());
        assertNull(service.status().lastSuccessAt());
    }

    @Test
    void activitiesOlderThanWindowStopPagingAndAreNotStored() {
        props.setPageSize(2);
        server.listReply = call -> Reply.ok("[" + RUN + ","
                + FakeGarminServer.activity("9", "running", "2026-11-01 10:00:00", 600, null, null) + "]");
        GarminSyncService service = service();
        service.runScheduled();
        assertEquals(1, server.listCalls.get());
        assertEquals(1, ownerSessions().size());
        assertEquals(State.SUCCESS, service.status().state());
    }

    @Test
    void errorAfterAcceptedPageKeepsStoredSessionsAndReportsPartial() {
        props.setPageSize(1);
        server.listReply = call -> call == 1 ? Reply.ok("[" + RUN + "]") : Reply.status(502);
        GarminSyncService service = service();
        service.runScheduled();
        assertEquals(State.PARTIAL, service.status().state());
        assertEquals("UPSTREAM_ERROR", service.status().problemCode());
        assertEquals(1, ownerSessions().size());
    }

    @Test
    void parallelTriggersProduceExactlyOneRun() throws Exception {
        CountDownLatch inList = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        server.listReply = call -> {
            inList.countDown();
            try {
                release.await(10, TimeUnit.SECONDS);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
            }
            return Reply.ok("[" + RUN + "]");
        };
        GarminSyncService service = service();
        ExecutorService pool = Executors.newFixedThreadPool(10);
        Future<Boolean> first = pool.submit(service::runScheduled);
        assertTrue(inList.await(10, TimeUnit.SECONDS));

        List<Future<Object>> others = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            boolean manual = i % 2 == 0;
            others.add(pool.submit(() -> manual ? (Object) service.requestSync() : service.runScheduled()));
        }
        for (Future<Object> f : others) {
            Object result = f.get(10, TimeUnit.SECONDS);
            assertTrue(result.equals(GarminSyncService.TriggerResult.BUSY) || result.equals(false), String.valueOf(result));
        }
        assertEquals(State.RUNNING, service.status().state());
        release.countDown();
        assertTrue(first.get(10, TimeUnit.SECONDS));
        pool.shutdown();

        assertEquals(1, server.listCalls.get());
        assertEquals(1, server.tokenCalls.get());
        assertEquals(1, ownerSessions().size());
    }

    @Test
    void manualTriggerRunsAsynchronouslyOnce() throws Exception {
        listReturns(RUN);
        GarminSyncService service = service();
        assertEquals(GarminSyncService.TriggerResult.ACCEPTED, service.requestSync());
        long deadline = System.currentTimeMillis() + 10_000;
        while (service.status().state() != State.SUCCESS && System.currentTimeMillis() < deadline) {
            Thread.sleep(20);
        }
        assertEquals(State.SUCCESS, service.status().state());
        assertEquals(1, server.listCalls.get());
        assertNotNull(service.status().lastSuccessAt());
    }

    @Test
    void redirectsAreNeverFollowedWithAuthorization() {
        server.listReply = call -> new Reply(302, "{}", null, 0, server.baseUrl() + "/sink");
        GarminSyncService service = service();
        service.runScheduled();
        assertEquals("REDIRECT_BLOCKED", service.status().problemCode());
        assertTrue(server.listAuthHeaders.stream().noneMatch(h -> h.startsWith("SINK:")));
    }

    @Test
    void retryAfterParsing() {
        assertEquals(Duration.ofSeconds(30), GarminClient.parseRetryAfter("30"));
        assertEquals(Duration.ofHours(24), GarminClient.parseRetryAfter("999999999"));
        assertNull(GarminClient.parseRetryAfter("soon"));
        assertNull(GarminClient.parseRetryAfter(null));
    }

    @Test
    void tombstoneSurvivesRefetchAndExpires() throws Exception {
        listReturns(RUN);
        GarminSyncService service = service();
        service.runScheduled();
        long sessionId = ownerSessions().getFirst().getId();

        jdbc.update("update imported_activities set deleted_at = ?, purge_after = ? where user_id = ?",
                java.sql.Timestamp.from(NOW), java.sql.Timestamp.from(NOW.plus(Duration.ofDays(3))), owner.getId());
        jdbc.update("delete from training_sessions where id = ?", sessionId);

        service.runScheduled();
        assertEquals(0, ownerSessions().size());
        assertEquals(1, service.status().lastRun().known());

        clock.advance(Duration.ofDays(4));
        // Outside the window the activity would be skipped; inside, an expired marker is purged first.
        listReturns(FakeGarminServer.activity("21234567890123456", "running", "2026-11-25 09:00:00", 1832, null, null));
        service.runScheduled();
        assertEquals(1, ownerSessions().size());
    }
}
