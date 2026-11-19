package org.example.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.example.analytics.AnalyticsClient;
import org.example.integration.garmin.GarminSyncService.State;
import org.example.training.ImportedSessionService;
import org.example.training.SessionSource;
import org.example.training.SportType;
import org.example.user.User;
import org.example.user.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;

import java.security.Principal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class GarminImportedSessionTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserRepository users;
    @Autowired ImportedSessionService importer;
    @Autowired JdbcTemplate jdbc;
    @MockitoBean AnalyticsClient analytics;

    private record Account(String bearer, User user) {
    }

    private Account register() throws Exception {
        String email = "imp-" + UUID.randomUUID() + "@loadpace.dev";
        String body = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"" + email + "\",\"password\":\"strongpass1\",\"displayName\":\"T\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return new Account("Bearer " + json.readTree(body).get("token").asText(), users.findByEmail(email).orElseThrow());
    }

    private long importRun(User user, String externalId) {
        importer.accept(user.getId(), SessionSource.GARMIN_CONNECT, new ImportedSessionService.ImportedActivityData(
                externalId, SportType.RUN, Instant.parse("2026-11-21T23:40:00Z"), LocalDate.parse("2026-11-22"),
                1832, 31, 5.23, 152));
        return jdbc.queryForObject("select id from training_sessions where user_id = ? and external_activity_id = ?",
                Long.class, user.getId(), externalId);
    }

    @Test
    void rpeOnImportedSessionKeepsIdAndMetadataAndRetriesAfterAnalyticsFailure() throws Exception {
        Account a = register();
        long id = importRun(a.user(), "7001");
        mvc.perform(get("/api/sessions/{id}", id).header("Authorization", a.bearer()))
                .andExpect(jsonPath("$.source").value("GARMIN_CONNECT"))
                .andExpect(jsonPath("$.srpeAu").isEmpty())
                .andExpect(jsonPath("$.loadMethod").isEmpty())
                .andExpect(jsonPath("$.externalActivityId").doesNotExist());

        when(analytics.estimate(eq(SportType.RUN), eq(31), eq(6), eq(152), any(User.class)))
                .thenThrow(new AnalyticsClient.AnalyticsUnavailableException());
        mvc.perform(patch("/api/sessions/{id}", id).header("Authorization", a.bearer())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"rpe\":6,\"notes\":\"felt ok\"}"))
                .andExpect(status().isServiceUnavailable());
        mvc.perform(get("/api/sessions/{id}", id).header("Authorization", a.bearer()))
                .andExpect(jsonPath("$.rpe").isEmpty())
                .andExpect(jsonPath("$.notes").isEmpty())
                .andExpect(jsonPath("$.durationMin").value(31));

        when(analytics.estimate(eq(SportType.RUN), eq(31), eq(6), eq(152), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(186.0, null));
        mvc.perform(patch("/api/sessions/{id}", id).header("Authorization", a.bearer())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"rpe\":6,\"notes\":\"felt ok\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.srpeAu").value(186.0))
                .andExpect(jsonPath("$.loadMethod").value("S-RPE"))
                .andExpect(jsonPath("$.source").value("GARMIN_CONNECT"))
                .andExpect(jsonPath("$.startedAt").value("2026-11-21T23:40:00Z"))
                .andExpect(jsonPath("$.durationSeconds").value(1832))
                .andExpect(jsonPath("$.date").value("2026-11-22"))
                .andExpect(jsonPath("$.distanceKm").value(5.23))
                .andExpect(jsonPath("$.avgHr").value(152));
        mvc.perform(get("/api/sessions").header("Authorization", a.bearer()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(id));

        when(analytics.estimate(eq(SportType.RUN), eq(31), eq(null), eq(152), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(null, null));
        mvc.perform(patch("/api/sessions/{id}", id).header("Authorization", a.bearer())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"rpe\":null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.srpeAu").isEmpty())
                .andExpect(jsonPath("$.loadMethod").isEmpty());
    }

    @Test
    void measurementsAndOriginOfImportedSessionAreReadOnly() throws Exception {
        Account a = register();
        long id = importRun(a.user(), "7002");
        for (String body : new String[] {"{\"durationMin\":40}", "{\"date\":\"2026-11-20\"}", "{\"type\":\"CYCLE\"}",
                "{\"distanceKm\":9}", "{\"avgHr\":140}", "{\"source\":\"MANUAL\"}", "{\"externalActivityId\":\"1\"}"}) {
            mvc.perform(patch("/api/sessions/{id}", id).header("Authorization", a.bearer())
                            .contentType(MediaType.APPLICATION_JSON).content(body))
                    .andExpect(status().isBadRequest());
        }
        mvc.perform(patch("/api/sessions/{id}", id).header("Authorization", a.bearer())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"notes\":\"only a note\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.notes").value("only a note"))
                .andExpect(jsonPath("$.durationMin").value(31));
    }

    @Test
    void sessionsOfOtherAccountsAreIsolated() throws Exception {
        Account owner = register();
        Account other = register();
        long id = importRun(owner.user(), "7003");
        mvc.perform(get("/api/sessions").header("Authorization", other.bearer()))
                .andExpect(jsonPath("$.length()").value(0));
        mvc.perform(patch("/api/sessions/{id}", id).header("Authorization", other.bearer())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"rpe\":5}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void deletedImportedSessionLeavesMeasurementFreeMarkerAndIsNotRecreated() throws Exception {
        Account a = register();
        long id = importRun(a.user(), "7004");
        mvc.perform(delete("/api/sessions/{id}", id).header("Authorization", a.bearer()))
                .andExpect(status().isNoContent());

        var marker = jdbc.queryForMap("select * from imported_activities where user_id = ?", a.user().getId());
        assertEquals("7004", marker.get("EXTERNAL_ACTIVITY_ID"));
        assertFalse(marker.get("DELETED_AT") == null);
        assertFalse(marker.get("PURGE_AFTER") == null);
        assertFalse(marker.keySet().stream().anyMatch(k -> k.toString().matches("(?i).*(HR|DISTANCE|DURATION|RPE).*")));

        var outcome = importer.accept(a.user().getId(), SessionSource.GARMIN_CONNECT,
                new ImportedSessionService.ImportedActivityData("7004", SportType.RUN,
                        Instant.parse("2026-11-21T23:40:00Z"), LocalDate.parse("2026-11-22"), 1832, 31, null, null));
        assertEquals(ImportedSessionService.ImportOutcome.KNOWN, outcome);
        mvc.perform(get("/api/sessions").header("Authorization", a.bearer()))
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void integrationEndpointsRequireAuthenticationAndDefaultInstallationDeniesEveryone() throws Exception {
        mvc.perform(get("/api/integrations/garmin/status")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/integrations/garmin/sync")).andExpect(status().isUnauthorized());
        Account a = register();
        mvc.perform(get("/api/integrations/garmin/status").header("Authorization", a.bearer()))
                .andExpect(status().isForbidden());
        mvc.perform(post("/api/integrations/garmin/sync").header("Authorization", a.bearer()))
                .andExpect(status().isForbidden());
    }

    @Test
    void onlyConfiguredOwnerSeesStatusAndTriggersSync() throws Exception {
        Account owner = register();
        Account other = register();
        GarminProperties props = new GarminProperties();
        props.setEnabled(true);
        props.setApiKey(FakeGarminServer.FAKE_KEY);
        props.setAllowCustomHost(true);
        props.setBaseUrl("http://127.0.0.1:1");
        props.setOwnerUserId(owner.user().getId());
        GarminSyncService sync = new GarminSyncService(props, new GarminClient(props, json),
                importer, users, Clock.systemUTC());
        MockMvc standalone = MockMvcBuilders.standaloneSetup(
                new GarminController(sync, users, Clock.systemUTC())).build();
        Principal ownerPrincipal = new UsernamePasswordAuthenticationToken(owner.user().getEmail(), null);
        Principal otherPrincipal = new UsernamePasswordAuthenticationToken(other.user().getEmail(), null);

        standalone.perform(get("/api/integrations/garmin/status").principal(ownerPrincipal))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("IDLE"))
                .andExpect(jsonPath("$.apiKey").doesNotExist());
        standalone.perform(get("/api/integrations/garmin/status").principal(otherPrincipal))
                .andExpect(status().isForbidden());
        standalone.perform(post("/api/integrations/garmin/sync").principal(otherPrincipal))
                .andExpect(status().isForbidden());
        standalone.perform(post("/api/integrations/garmin/sync").principal(ownerPrincipal))
                .andExpect(status().isAccepted());
        long deadline = System.currentTimeMillis() + 10_000;
        while (sync.status().state() == State.RUNNING || sync.status().state() == State.IDLE) {
            if (System.currentTimeMillis() > deadline) break;
            Thread.sleep(20);
        }
        // The unreachable provider ends the run with a safe code only.
        String body = standalone.perform(get("/api/integrations/garmin/status").principal(ownerPrincipal))
                .andReturn().getResponse().getContentAsString();
        JsonNode node = json.readTree(body);
        assertEquals("ERROR", node.get("state").asText());
        assertFalse(body.contains(FakeGarminServer.FAKE_KEY));
    }

    @Test
    void busyAndRateLimitedResponsesDoNotStartNewWork() throws Exception {
        GarminSyncService busy = mock(GarminSyncService.class);
        Account a = register();
        when(busy.ownerUserId()).thenReturn(a.user().getId());
        when(busy.status()).thenReturn(new GarminSyncService.Status(State.RUNNING, null, null, null, null, null));
        when(busy.requestSync()).thenReturn(GarminSyncService.TriggerResult.BUSY);
        MockMvc standalone = MockMvcBuilders.standaloneSetup(new GarminController(busy, users, Clock.systemUTC())).build();
        Principal p = new UsernamePasswordAuthenticationToken(a.user().getEmail(), null);
        standalone.perform(post("/api/integrations/garmin/sync").principal(p))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.state").value("RUNNING"));

        when(busy.requestSync()).thenReturn(GarminSyncService.TriggerResult.RATE_LIMITED);
        when(busy.status()).thenReturn(new GarminSyncService.Status(
                State.ERROR, null, null, null, "RATE_LIMITED", Instant.now().plusSeconds(90)));
        standalone.perform(post("/api/integrations/garmin/sync").principal(p))
                .andExpect(status().isTooManyRequests())
                .andExpect(header().exists("Retry-After"));
    }
}
