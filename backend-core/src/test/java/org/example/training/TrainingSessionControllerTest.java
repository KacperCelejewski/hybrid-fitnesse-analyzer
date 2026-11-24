package org.example.training;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.example.analytics.AnalyticsClient;
import org.example.user.User;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class TrainingSessionControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @MockitoBean
    private AnalyticsClient analyticsClient;

    @BeforeEach
    void stubAnalytics() {
        when(analyticsClient.estimate(any(), any(), any(), any(), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(420.0, null));
    }

    private String registerAndGetToken(String email) throws Exception {
        String body = """
                {"email":"%s","password":"strongpass1","displayName":"Tester"}
                """.formatted(email);
        String response = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        JsonNode node = objectMapper.readTree(response);
        return node.get("token").asText();
    }

    private long createSession(String token, String body) throws Exception {
        String response = mockMvc.perform(post("/api/sessions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return objectMapper.readTree(response).get("id").asLong();
    }

    @Test
    void createSessionPersistsLoadFromAnalyticsEngine() throws Exception {
        String token = registerAndGetToken("strength@loadpace.dev");
        String session = """
                {"date":"2026-06-10","type":"STRENGTH","durationMin":60,"rpe":7,"sets":18}
                """;

        mockMvc.perform(post("/api/sessions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(session))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.loadMethod").value("S-RPE"))
                .andExpect(jsonPath("$.loadAu").value(420.0))
                .andExpect(jsonPath("$.srpeAu").value(420.0))
                .andExpect(jsonPath("$.trimpAu").isEmpty())
                .andExpect(jsonPath("$.sets").value(18))
                .andExpect(jsonPath("$.exercises").isEmpty())
                .andExpect(jsonPath("$.id").isNumber());
    }

    @Test
    void updateClearsOptionalFieldsAndRecalculatesWithoutCreatingAnotherSession() throws Exception {
        String token = registerAndGetToken("edit-run@loadpace.dev");
        long id = createSession(token, """
                {"date":"2026-06-10","type":"RUN","durationMin":30,"rpe":5,"distanceKm":6,"notes":"original"}
                """);
        when(analyticsClient.estimate(eq(SportType.RUN), eq(35), eq(5), any(), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(175.0, null));

        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"durationMin":35,"notes":null}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.durationMin").value(35))
                .andExpect(jsonPath("$.notes").isEmpty())
                .andExpect(jsonPath("$.loadAu").value(175.0));

        mockMvc.perform(get("/api/sessions").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[0].distanceKm").value(6))
                .andExpect(jsonPath("$[0].rpe").value(5));
    }

    @Test
    void strengthDetailsRemainOrderedAndInvalidReplacementKeepsPreviousValues() throws Exception {
        String token = registerAndGetToken("strength-details@loadpace.dev");
        long id = createSession(token, """
                {
                  "date":"2026-06-10","type":"STRENGTH","durationMin":60,"rpe":7,"sets":18,
                  "exercises":[
                    {"name":"Push-up","sets":[{"reps":12,"weightKg":0},{"reps":8,"weightKg":5.5}]},
                    {"name":"Row","sets":[{"reps":9,"weightKg":25}]}
                  ]
                }
                """);
        clearInvocations(analyticsClient);

        mockMvc.perform(get("/api/sessions/{id}", id).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sets").value(3))
                .andExpect(jsonPath("$.exercises[0].sets[0].weightKg").value(0))
                .andExpect(jsonPath("$.exercises[0].sets[1].weightKg").value(5.5))
                .andExpect(jsonPath("$.exercises[1].name").value("Row"));

        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"exercises":[{"name":"Squat","sets":[{"reps":5,"weightKg":45}]}]}
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sets").value(1))
                .andExpect(jsonPath("$.exercises[0].name").value("Squat"));

        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"exercises":[{"name":"Squat","sets":[{"reps":0,"weightKg":45}]}]}
                                """))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/sessions/{id}", id).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.sets").value(1))
                .andExpect(jsonPath("$.exercises[0].sets[0].reps").value(5));
        verifyNoInteractions(analyticsClient);
    }

    @Test
    void updateRejectsOtherOwnersAndServerManagedFields() throws Exception {
        String owner = registerAndGetToken("patch-owner@loadpace.dev");
        String other = registerAndGetToken("patch-other@loadpace.dev");
        long id = createSession(owner, """
                {"date":"2026-06-10","type":"RUN","durationMin":30,"rpe":5}
                """);

        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + other)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"notes":"foreign change"}
                                """))
                .andExpect(status().isNotFound());

        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + owner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"source":"GARMIN_CONNECT","loadAu":0}
                                """))
                .andExpect(status().isBadRequest());
    }

    @Test
    void updateKeepsSessionWhenAnalyticsIsUnavailable() throws Exception {
        String token = registerAndGetToken("patch-analytics@loadpace.dev");
        long id = createSession(token, """
                {"date":"2026-06-10","type":"RUN","durationMin":30,"rpe":5}
                """);
        when(analyticsClient.estimate(eq(SportType.RUN), eq(35), eq(5), any(), any(User.class)))
                .thenThrow(new AnalyticsClient.AnalyticsUnavailableException());

        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"durationMin":35,"notes":"must not be written"}
                                """))
                .andExpect(status().isServiceUnavailable());

        mockMvc.perform(get("/api/sessions/{id}", id).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.durationMin").value(30))
                .andExpect(jsonPath("$.notes").isEmpty());
    }

    @Test
    void listReturnsOnlyOwnSessions() throws Exception {
        String tokenA = registerAndGetToken("ownerA@loadpace.dev");
        String tokenB = registerAndGetToken("ownerB@loadpace.dev");

        mockMvc.perform(post("/api/sessions")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"date":"2026-06-10","type":"STRENGTH","durationMin":45,"rpe":6}
                                """))
                .andExpect(status().isCreated());

        mockMvc.perform(get("/api/sessions")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));

        mockMvc.perform(get("/api/sessions")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));
    }

    @Test
    void deleteRemovesSession() throws Exception {
        String token = registerAndGetToken("deleter@loadpace.dev");
        String created = mockMvc.perform(post("/api/sessions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"date":"2026-06-10","type":"RUN","durationMin":30,"rpe":5}
                                """))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        long id = objectMapper.readTree(created).get("id").asLong();

        mockMvc.perform(delete("/api/sessions/" + id)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/sessions/" + id)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isNotFound());
    }

    @Test
    void createRequiresAuthentication() throws Exception {
        mockMvc.perform(post("/api/sessions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"date":"2026-06-10","type":"STRENGTH","durationMin":60,"rpe":7}
                                """))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void sessionCanBeSavedWithoutMetricsAndUpdatedWhenRpeBecomesAvailable() throws Exception {
        when(analyticsClient.estimate(any(), any(), any(), any(), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(null, null));

        String token = registerAndGetToken("noload@loadpace.dev");
        long id = createSession(token, """
                {"date":"2026-06-10","type":"RUN","durationMin":40}
                """);
        mockMvc.perform(get("/api/sessions/{id}", id).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.srpeAu").isEmpty())
                .andExpect(jsonPath("$.trimpAu").isEmpty())
                .andExpect(jsonPath("$.loadAu").isEmpty())
                .andExpect(jsonPath("$.loadMethod").isEmpty());

        when(analyticsClient.estimate(eq(SportType.RUN), eq(40), eq(6), any(), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(240.0, null));
        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"rpe\":6}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.srpeAu").value(240.0));
    }

    @Test
    void runWithHeartRatePersistsTrimp() throws Exception {
        when(analyticsClient.estimate(any(), any(), any(), any(), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(300.0, 100.4));

        String token = registerAndGetToken("runner@loadpace.dev");
        mockMvc.perform(post("/api/sessions")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"date":"2026-06-10","type":"RUN","durationMin":60,"rpe":5,"avgHr":150}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.loadAu").value(300.0))
                .andExpect(jsonPath("$.trimp").value(100.4));
    }

    @Test
    void rpeOutOfRangeIsBadRequest() throws Exception {
        String token = registerAndGetToken("badrpe@loadpace.dev");
        for (int rpe : new int[] {0, 11}) {
            mockMvc.perform(post("/api/sessions")
                            .header("Authorization", "Bearer " + token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {"date":"2026-06-10","type":"RUN","durationMin":40,"rpe":%d}
                                    """.formatted(rpe)))
                    .andExpect(status().isBadRequest());
        }
    }

    @Test
    void olderTrimpSessionPreservesStoredResultAndDerivesSrpeUntilRecalculated() throws Exception {
        String email = "historical@loadpace.dev";
        String token = registerAndGetToken(email);
        long id = createSession(token, """
                {"date":"2026-06-10","type":"RUN","durationMin":60,"rpe":5,"avgHr":150}
                """);
        jdbcTemplate.update("""
                UPDATE training_sessions SET load_au = 100.4, load_method = 'TRIMP',
                    srpe_au = NULL, trimp_au = NULL WHERE id = ?
                """, id);
        clearInvocations(analyticsClient);

        mockMvc.perform(get("/api/sessions").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].srpeAu").value(300.0))
                .andExpect(jsonPath("$[0].trimpAu").value(100.4))
                .andExpect(jsonPath("$[0].trimp").value(100.4))
                .andExpect(jsonPath("$[0].loadAu").value(300.0));
        verifyNoInteractions(analyticsClient);

        when(analyticsClient.estimate(eq(SportType.RUN), eq(60), eq(5), any(), any(User.class)))
                .thenReturn(new AnalyticsClient.LoadMetrics(300.0, null));
        mockMvc.perform(patch("/api/sessions/{id}", id)
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"avgHr\":null}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.srpeAu").value(300.0))
                .andExpect(jsonPath("$.trimpAu").isEmpty())
                .andExpect(jsonPath("$.loadMethod").value("S-RPE"));
    }
}
