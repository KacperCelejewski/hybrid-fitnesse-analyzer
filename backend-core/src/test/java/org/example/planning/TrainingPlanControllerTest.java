package org.example.planning;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.example.analytics.AnalyticsClient;
import org.example.analytics.AnalyticsClient.FitnessPoint;
import org.example.analytics.AnalyticsClient.LoadMetrics;
import org.example.analytics.AnalyticsClient.ProjectionDay;
import org.example.analytics.AnalyticsClient.ProjectionResult;
import org.example.training.SportType;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Collections;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class TrainingPlanControllerTest {

    private static final String ZONE = "Europe/Warsaw";

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    @MockitoBean
    private AnalyticsClient analytics;

    @Test
    void profilePreferencesProduceAPersistedPlanWithoutLoggingSessions() throws Exception {
        String token = register("plan-profile@loadpace.dev");
        getCurrent(token).andExpect(status().isNotFound());
        savePreferences(token, "STRENGTH_FOCUS", "REGULAR");
        LocalDate start = tomorrow();
        String request = json.writeValueAsString(Map.of("timeZone", ZONE,
                "availableDates", List.of(start.plusDays(4), start, start.plusDays(2))));

        String response = mvc.perform(post("/api/plans/generate")
                        .header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.startDate").value(start.toString()))
                .andExpect(jsonPath("$.timeZone").value(ZONE))
                .andExpect(jsonPath("$.days.length()").value(7))
                .andExpect(jsonPath("$.days[0].session.type").value("STRENGTH"))
                .andExpect(jsonPath("$.days[0].session.durationMin").value(45))
                .andExpect(jsonPath("$.days[0].session.targetRpe").value(5))
                .andExpect(jsonPath("$.days[1].session").value(nullValue()))
                .andExpect(jsonPath("$.days[2].session.type").value("RUN"))
                .andExpect(jsonPath("$.days[2].session.durationMin").value(35))
                .andExpect(jsonPath("$.days[4].session.type").value("STRENGTH"))
                .andExpect(jsonPath("$.days[6].date").value(start.plusDays(6).toString()))
                .andReturn().getResponse().getContentAsString();

        String loaded = getCurrent(token).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertEquals(json.readTree(response), json.readTree(loaded));
        mvc.perform(get("/api/sessions").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void ownerCanEditAndRemoveAFutureSessionWithoutChangingPlanId() throws Exception {
        String token = register("plan-edit@loadpace.dev");
        savePreferences(token, "RUN_FOCUS", "BEGINNER");
        LocalDate start = tomorrow().plusDays(1);
        JsonNode first = generate(token, start, List.of(start, start.plusDays(3)));
        long id = first.path("id").asLong();

        String edited = mvc.perform(patch("/api/plans/{id}/days/{date}", id, start)
                        .header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"durationMin\":42}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.days[0].session.durationMin").value(42))
                .andExpect(jsonPath("$.days[0].session.targetRpe").value(4))
                .andReturn().getResponse().getContentAsString();
        assertNotEquals(first.path("updatedAt"), json.readTree(edited).path("updatedAt"));

        mvc.perform(patch("/api/plans/{id}/days/{date}", id, start.plusDays(3))
                        .header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"session\":null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.days[3].session").value(nullValue()));
        getCurrent(token).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].session.durationMin").value(42))
                .andExpect(jsonPath("$.days[3].session").value(nullValue()));

        JsonNode replacement = generate(token, start, List.of(start.plusDays(1), start.plusDays(2)));
        assertEquals(id, replacement.path("id").asLong());
        getCurrent(token).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].session").value(nullValue()))
                .andExpect(jsonPath("$.days[1].session.type").value("RUN"));
    }

    @Test
    void rejectsInvalidAvailabilityAndProtectsPlanOwnership() throws Exception {
        String owner = register("plan-owner@loadpace.dev");
        String other = register("plan-other@loadpace.dev");
        LocalDate start = tomorrow();
        String request = json.writeValueAsString(Map.of(
                "startDate", start, "timeZone", ZONE, "availableDates", List.of(start, start)));
        mvc.perform(post("/api/plans/generate").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isBadRequest());

        savePreferences(owner, "BALANCED", "BEGINNER");
        mvc.perform(post("/api/plans/generate").header("Authorization", owner)
                        .contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isBadRequest());
        JsonNode first = generate(owner, start, List.of(start, start.plusDays(3), start.plusDays(5)));
        long id = first.path("id").asLong();
        mvc.perform(get("/api/plans/current")).andExpect(status().isUnauthorized());
        getCurrent(other).andExpect(status().isNotFound());

        mvc.perform(patch("/api/plans/{id}/days/{date}", id, start)
                        .header("Authorization", other).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetRpe\":3}"))
                .andExpect(status().isNotFound());
        mvc.perform(patch("/api/plans/{id}/days/{date}", id, start.plusDays(1))
                        .header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetRpe\":3}"))
                .andExpect(status().isBadRequest());
        mvc.perform(patch("/api/plans/{id}/days/{date}", id, start)
                        .header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"targetRpe\":10.5}"))
                .andExpect(status().isBadRequest());
        getCurrent(owner).andExpect(status().isOk())
                .andExpect(jsonPath("$.days[0].session.targetRpe").value(4))
                .andExpect(jsonPath("$.days[5].session.type").value("RUN"));
    }

    @Test
    void projectionUsesOwnPartialSrpeHistoryAndUpdatedFutureLoad() throws Exception {
        String owner = register("projection-owner@loadpace.dev");
        String other = register("projection-other@loadpace.dev");
        savePreferences(owner, "RUN_FOCUS", "BEGINNER");
        LocalDate tomorrow = tomorrow();
        LocalDate start = tomorrow.plusDays(1);
        LocalDate today = tomorrow.minusDays(1);
        long id = generate(owner, start, List.of(start, start.plusDays(2))).path("id").asLong();

        mvc.perform(get("/api/plans/{id}/projection", id).header("Authorization", other))
                .andExpect(status().isNotFound());
        verifyNoInteractions(analytics);
        when(analytics.estimate(eq(SportType.RUN), eq(42), eq(5), eq(null), any()))
                .thenReturn(new LoadMetrics(210.0, 100.0));
        when(analytics.estimate(eq(SportType.RUN), eq(30), eq(null), eq(null), any()))
                .thenReturn(new LoadMetrics(null, 50.0));
        logRun(owner, today, 42, 5);
        logRun(owner, today, 30, null);

        when(analytics.project(anyList())).thenAnswer(call -> {
            List<ProjectionDay> days = call.getArgument(0);
            assertEquals(92, days.size());
            assertEquals(today.minusDays(83), days.getFirst().date());
            return new ProjectionResult(Collections.nCopies(days.size(), new FitnessPoint(31, 28, 3)), -7);
        });
        getProjection(owner, id)
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.timeZone").value(ZONE))
                .andExpect(jsonPath("$.planOnly").value(false))
                .andExpect(jsonPath("$.warnings[1]").value("MISSING_RPE"))
                .andExpect(jsonPath("$.points[13].date").value(today.toString()))
                .andExpect(jsonPath("$.points[13].loadAu").value(210))
                .andExpect(jsonPath("$.points[13].quality").value("MISSING_RPE"))
                .andExpect(jsonPath("$.points[14].quality").value("UNSCHEDULED"))
                .andExpect(jsonPath("$.points[15].loadAu").value(120))
                .andExpect(jsonPath("$.points[16].quality").value("PLANNED_REST"))
                .andExpect(jsonPath("$.points[22].phase").value("AFTER_PLAN"))
                .andExpect(jsonPath("$.points[22].tsb").value(-7))
                .andExpect(jsonPath("$.points[22].ctl").doesNotExist());

        String edited = mvc.perform(patch("/api/plans/{id}/days/{date}", id, start)
                        .header("Authorization", owner).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"durationMin\":20}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        getProjection(owner, id)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.planUpdatedAt").value(json.readTree(edited).path("updatedAt").asText()))
                .andExpect(jsonPath("$.points[13].loadAu").value(210))
                .andExpect(jsonPath("$.points[15].loadAu").value(80));
    }

    @Test
    void recoveryHistoryNeedsCompleteLogsThroughoutTheProjectionWindow() throws Exception {
        String owner = register("projection-recovery@loadpace.dev");
        savePreferences(owner, "RUN_FOCUS", "BEGINNER");
        LocalDate tomorrow = tomorrow();
        LocalDate today = tomorrow.minusDays(1);
        long id = generate(owner, tomorrow, List.of(tomorrow, tomorrow.plusDays(2))).path("id").asLong();
        when(analytics.estimate(eq(SportType.RUN), eq(60), eq(5), eq(null), any()))
                .thenReturn(new LoadMetrics(300.0, 100.0));
        when(analytics.project(anyList())).thenAnswer(call -> {
            List<ProjectionDay> days = call.getArgument(0);
            return new ProjectionResult(Collections.nCopies(days.size(), new FitnessPoint(31, 28, 3)), -7);
        });

        getProjection(owner, id).andExpect(status().isOk())
                .andExpect(jsonPath("$.recoveryHistoryMature").value(false));

        List<Integer> loggedOffsets = List.of(0, 3, 6, 9);
        for (int offset : loggedOffsets) {
            logRun(owner, today.minusDays(offset), 60, 5);
        }
        getProjection(owner, id).andExpect(status().isOk())
                .andExpect(jsonPath("$.recoveryHistoryMature").value(false));

        logRun(owner, today.minusDays(70), 60, 5);
        getProjection(owner, id).andExpect(status().isOk())
                .andExpect(jsonPath("$.recoveryHistoryMature").value(false));

        for (int blockStart : List.of(14, 28, 42, 70)) {
            for (int offset : loggedOffsets) {
                if (blockStart + offset != 70) {
                    logRun(owner, today.minusDays(blockStart + offset), 60, 5);
                }
            }
        }
        getProjection(owner, id).andExpect(status().isOk())
                .andExpect(jsonPath("$.recoveryHistoryMature").value(false));

        for (int offset : loggedOffsets) {
            logRun(owner, today.minusDays(56 + offset), 60, 5);
        }
        getProjection(owner, id).andExpect(status().isOk())
                .andExpect(jsonPath("$.recoveryHistoryMature").value(true));
    }

    @Test
    void analyticsUnavailableDoesNotPreventReadingThePlan() throws Exception {
        String owner = register("projection-offline@loadpace.dev");
        savePreferences(owner, "BALANCED", "BEGINNER");
        LocalDate start = tomorrow();
        long id = generate(owner, start, List.of(start, start.plusDays(1))).path("id").asLong();
        when(analytics.project(anyList())).thenThrow(new AnalyticsClient.AnalyticsUnavailableException());

        getProjection(owner, id).andExpect(status().isServiceUnavailable());
        getCurrent(owner).andExpect(status().isOk()).andExpect(jsonPath("$.id").value(id));
    }

    private org.springframework.test.web.servlet.ResultActions getProjection(String token, long id) throws Exception {
        return mvc.perform(get("/api/plans/{id}/projection", id).header("Authorization", token));
    }

    private void logRun(String token, LocalDate day, int minutes, Integer rpe) throws Exception {
        var payload = json.createObjectNode().put("date", day.toString()).put("type", "RUN")
                .put("durationMin", minutes);
        if (rpe != null) {
            payload.put("rpe", rpe);
        }
        mvc.perform(post("/api/sessions").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content(payload.toString()))
                .andExpect(status().isCreated());
    }

    private LocalDate tomorrow() {
        return LocalDate.now(ZoneId.of(ZONE)).plusDays(1);
    }

    private org.springframework.test.web.servlet.ResultActions getCurrent(String token) throws Exception {
        return mvc.perform(get("/api/plans/current").header("Authorization", token));
    }

    private JsonNode generate(String token, LocalDate start, List<LocalDate> dates) throws Exception {
        String request = json.writeValueAsString(Map.of("startDate", start, "timeZone", ZONE, "availableDates", dates));
        String response = mvc.perform(post("/api/plans/generate").header("Authorization", token)
                        .contentType(MediaType.APPLICATION_JSON).content(request))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(response);
    }

    private void savePreferences(String token, String goal, String level) throws Exception {
        mvc.perform(put("/api/profile").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("trainingGoal", goal, "trainingLevel", level))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.trainingGoal").value(goal))
                .andExpect(jsonPath("$.trainingLevel").value(level));
    }

    private String register(String email) throws Exception {
        String response = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of(
                                "email", email, "password", "strongpass1", "displayName", "Tester"))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return "Bearer " + json.readTree(response).path("token").asText();
    }
}
