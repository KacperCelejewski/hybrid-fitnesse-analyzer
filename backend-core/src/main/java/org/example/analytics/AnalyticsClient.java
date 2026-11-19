package org.example.analytics;

import com.fasterxml.jackson.annotation.JsonFormat;
import com.fasterxml.jackson.annotation.JsonProperty;
import org.example.training.SportType;
import org.example.user.User;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.LocalDate;
import java.util.List;

/**
 * Client for the analytics engine (Python/FastAPI), which owns the training-load
 * models (TRIMP and session-RPE). The backend delegates all load estimation here.
 */
@Component
public class AnalyticsClient {

    private final RestClient restClient;

    public AnalyticsClient(@Value("${loadpace.analytics.base-url}") String baseUrl) {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(2_000);
        requestFactory.setReadTimeout(5_000);
        this.restClient = RestClient.builder().baseUrl(baseUrl).requestFactory(requestFactory).build();
    }

    public record LoadMetrics(
            @JsonProperty(required = true) Double srpeAu,
            @JsonProperty(required = true) Double trimpAu
    ) {
    }

    private record LoadRequest(
            String type,
            Integer durationMin,
            Integer rpe,
            Integer avgHr,
            Integer restingHr,
            Integer maxHr) {
    }

    public enum ProjectionPhase {
        ACTUAL, FORECAST, AFTER_PLAN
    }

    public enum ProjectionQuality {
        KNOWN, HISTORY_GAP, MISSING_RPE, PLANNED_SESSION, PLANNED_REST, UNSCHEDULED
    }

    public record ProjectionDay(
            @JsonFormat(shape = JsonFormat.Shape.STRING) LocalDate date,
            ProjectionPhase phase, double loadAu, ProjectionQuality quality
    ) {
    }

    public record FitnessPoint(
            @JsonProperty(required = true) double ctl,
            @JsonProperty(required = true) double atl,
            @JsonProperty(required = true) double tsb
    ) {
        boolean isFinite() {
            return Double.isFinite(ctl) && Double.isFinite(atl) && Double.isFinite(tsb);
        }
    }

    public record ProjectionResult(
            @JsonProperty(required = true) List<FitnessPoint> points,
            @JsonProperty(required = true) double nextTsb
    ) {
    }

    private record ProjectionRequest(List<ProjectionDay> days) {
    }

    public LoadMetrics estimate(SportType type, Integer durationMin, Integer rpe, Integer avgHr, User user) {
        LoadRequest body = new LoadRequest(
                type.name(), durationMin, rpe, avgHr, user.getRestingHr(), user.getMaxHr());
        try {
            LoadMetrics response = restClient.post()
                    .uri("/calculate-metrics")
                    .body(body)
                    .retrieve()
                    .body(LoadMetrics.class);
            if (response == null) {
                throw new AnalyticsUnavailableException();
            }
            return response;
        } catch (HttpClientErrorException.UnprocessableEntity ex) {
            throw new IllegalArgumentException("Invalid training-load inputs");
        } catch (RestClientException ex) {
            throw new AnalyticsUnavailableException();
        }
    }

    public ProjectionResult project(List<ProjectionDay> days) {
        try {
            ProjectionResult result = restClient.post()
                    .uri("/projection")
                    .body(new ProjectionRequest(days))
                    .retrieve()
                    .body(ProjectionResult.class);
            if (result == null || result.points() == null || result.points().size() != days.size()
                    || !Double.isFinite(result.nextTsb())
                    || result.points().stream().anyMatch(point -> point == null || !point.isFinite())) {
                throw new AnalyticsUnavailableException();
            }
            return result;
        } catch (RestClientException ex) {
            throw new AnalyticsUnavailableException();
        }
    }

    public static class AnalyticsUnavailableException extends RuntimeException {
        public AnalyticsUnavailableException() {
            super("Analytics engine is unavailable");
        }
    }
}
