package org.example.planning;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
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
