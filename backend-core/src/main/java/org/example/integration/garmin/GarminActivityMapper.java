package org.example.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import org.example.training.ImportedSessionService.ImportedActivityData;
import org.example.training.SportType;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.Set;
import java.util.regex.Pattern;

/** Maps the field names and units assumed for a Garmin activity summary. */
final class GarminActivityMapper {

    sealed interface Result {
    }

    record Mapped(ImportedActivityData data, Instant startedAt) implements Result {
    }

    record Skipped(boolean unsupported) implements Result {
    }

    private static final Set<String> RUN_TYPES = Set.of("running", "trail_running", "treadmill_running");
    private static final Pattern ID = Pattern.compile("[0-9A-Za-z_-]{1,64}");
    private static final DateTimeFormatter GMT_TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final int MAX_SECONDS = 86_400;

    private GarminActivityMapper() {
    }

    static Result map(JsonNode node, ZoneId zone) {
        String id = externalId(node.path("activityId"));
        Instant start = start(node.path("startTimeGMT"));
        JsonNode duration = node.path("duration");
        if (id == null || start == null || !duration.isNumber() || !Double.isFinite(duration.asDouble())) {
            return new Skipped(false);
        }
        long seconds = Math.round(duration.asDouble());
        if (seconds < 1 || seconds > MAX_SECONDS) {
            return new Skipped(false);
        }
        String type = node.path("activityType").path("typeKey").asText("");
        if (!RUN_TYPES.contains(type)) {
            return new Skipped(true);
        }
        int minutes = Math.min(1440, (int) Math.max(1, Math.floor(seconds / 60.0 + 0.5)));

        Double distanceKm = null;
        JsonNode distance = node.path("distance");
        if (distance.isNumber() && Double.isFinite(distance.asDouble()) && distance.asDouble() > 0) {
            distanceKm = Math.round(distance.asDouble() / 10.0) / 100.0;
            if (distanceKm <= 0) {
                distanceKm = null;
            }
        }
        Integer avgHr = null;
        JsonNode hr = node.path("averageHR");
        if (hr.isNumber() && Double.isFinite(hr.asDouble())) {
            long rounded = Math.round(hr.asDouble());
            if (rounded >= 1 && rounded <= 250) {
                avgHr = (int) rounded;
            }
        }
        return new Mapped(new ImportedActivityData(
                id, SportType.RUN, start, start.atZone(zone).toLocalDate(),
                (int) seconds, minutes, distanceKm, avgHr), start);
    }

    private static String externalId(JsonNode node) {
        if (node.isIntegralNumber()) {
            return node.bigIntegerValue().signum() > 0 ? node.bigIntegerValue().toString() : null;
        }
        if (node.isTextual() && ID.matcher(node.asText()).matches()) {
            return node.asText();
        }
        return null;
    }

    private static Instant start(JsonNode node) {
        if (!node.isTextual()) {
            return null;
        }
        String text = node.asText();
        try {
            return text.endsWith("Z") ? Instant.parse(text)
                    : LocalDateTime.parse(text, GMT_TIME).toInstant(ZoneOffset.UTC);
        } catch (DateTimeParseException ex) {
            return null;
        }
    }
}
