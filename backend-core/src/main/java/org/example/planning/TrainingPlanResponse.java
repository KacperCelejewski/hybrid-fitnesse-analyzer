package org.example.planning;

import org.example.training.SportType;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.stream.IntStream;

public record TrainingPlanResponse(
        Long id,
        LocalDate startDate,
        String timeZone,
        Instant generatedAt,
        Instant updatedAt,
        List<Day> days
) {
    static TrainingPlanResponse from(TrainingPlan plan) {
        List<Day> days = IntStream.range(0, 7)
                .mapToObj(plan.getStartDate()::plusDays)
                .map(date -> new Day(date, Session.from(plan.sessionOn(date))))
                .toList();
        return new TrainingPlanResponse(plan.getId(), plan.getStartDate(), plan.getTimeZone(),
                plan.getGeneratedAt(), plan.getUpdatedAt(), days);
    }

    public record Day(LocalDate date, Session session) {
    }

    public record Session(SportType type, int durationMin, int targetRpe, String title) {
        private static Session from(PlannedSession session) {
            if (session == null) {
                return null;
            }
            String title = session.getType() == SportType.RUN ? "Run" : "Strength training";
            return new Session(session.getType(), session.getDurationMin(), session.getTargetRpe(), title);
        }
    }
}
