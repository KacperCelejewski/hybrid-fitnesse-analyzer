package org.example.training;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.util.List;

public record StrengthExercise(
        @NotBlank @Size(max = 80) String name,
        @NotNull @Size(min = 1, max = 30) List<@NotNull @Valid ExerciseSet> sets
) {
    public record ExerciseSet(
            @NotNull @Min(1) @Max(300) Integer reps,
            @NotNull @DecimalMin("0") @DecimalMax("1000") BigDecimal weightKg
    ) {}
}
