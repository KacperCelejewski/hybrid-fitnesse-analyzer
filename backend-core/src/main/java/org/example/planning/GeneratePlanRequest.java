package org.example.planning;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;

public record GeneratePlanRequest(
        LocalDate startDate,
        @NotBlank @Size(max = 64) String timeZone,
        @NotNull @Size(min = 2, max = 4) List<@NotNull LocalDate> availableDates
) {
}
