package org.example.planning;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.example.analytics.AnalyticsClient.ProjectionPhase;
import org.example.analytics.AnalyticsClient.ProjectionQuality;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record PlanProjectionResponse(
        Long planId,
        Instant planUpdatedAt,
        String timeZone,
        Instant generatedAt,
        String modelVersion,
        boolean planOnly,
        boolean recoveryHistoryMature,
        List<String> warnings,
        List<Point> points
) {
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Point(
            LocalDate date,
            ProjectionPhase phase,
            Double loadAu,
            Double ctl,
            Double atl,
            double tsb,
            ProjectionQuality quality
    ) {
    }
}
