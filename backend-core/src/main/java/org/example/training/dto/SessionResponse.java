package org.example.training.dto;

import org.example.training.SportType;
import org.example.training.SessionSource;
import org.example.training.StrengthExercise;
import org.example.training.TrainingSession;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record SessionResponse(
        Long id,
        LocalDate date,
        SportType type,
        Integer durationMin,
        Integer rpe,
        Integer avgHr,
        Double distanceKm,
        Integer sets,
        String notes,
        Double loadAu,
        String loadMethod,
        Double srpeAu,
        Double trimpAu,
        Double trimp,
        List<StrengthExercise> exercises,
        SessionSource source,
        Instant startedAt,
        Integer durationSeconds
) {
    public static SessionResponse from(TrainingSession s) {
        Double srpe = s.getSrpeAu();
        Double trimp = s.getTrimpAu();
        return new SessionResponse(
                s.getId(),
                s.getDate(),
                s.getType(),
                s.getDurationMin(),
                s.getRpe(),
                s.getAvgHr(),
                s.getDistanceKm(),
                s.getSets(),
                s.getNotes(),
                srpe,
                srpe == null ? null : "S-RPE",
                srpe,
                trimp,
                trimp,
                s.getExercises(),
                s.getSource(),
                s.getStartedAt(),
                s.getDurationSeconds());
    }
}
