package org.example.integration.garmin;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;

/** Redirects are disabled to keep credentials on the configured host. */
@Component
public class GarminClient {

    private static final int MAX_BODY_BYTES = 2 * 1024 * 1024;
    private static final Duration MAX_RETRY_AFTER = Duration.ofHours(24);

    private final GarminProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient httpClient;

    public GarminClient(GarminProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.httpClient = HttpClient.newBuilder()
                .followRedirects(HttpClient.Redirect.NEVER)
                .connectTimeout(properties.getConnectTimeout())
                .build();
    }

    public record AccessToken(String value, Duration validFor) {
    }

    public AccessToken exchangeToken(String apiKey) {
        JsonNode body = send(HttpRequest.newBuilder(resolve(properties.getTokenPath(), ""))
                .POST(HttpRequest.BodyPublishers.noBody())
                .header("Authorization", "ApiKey " + apiKey));
        String token = firstText(body, "access_token", "accessToken", "token");
        if (token == null) {
            throw new GarminException(GarminException.Code.BAD_RESPONSE, null);
        }
        JsonNode expires = body.path("expires_in");
        Duration validFor = expires.canConvertToLong() && expires.asLong() > 0
                ? Duration.ofSeconds(expires.asLong()) : Duration.ofHours(24);
        return new AccessToken(token, validFor);
    }

    /** Expects activities ordered newest first. */
    public List<JsonNode> fetchActivities(String token, int start, int limit) {
        JsonNode body = send(HttpRequest.newBuilder(
                        resolve(properties.getActivitiesPath(), "?start=" + start + "&limit=" + limit))
                .GET()
                .header("Authorization", "Bearer " + token));
        if (!body.isArray()) {
            throw new GarminException(GarminException.Code.BAD_RESPONSE, null);
        }
        List<JsonNode> items = new ArrayList<>();
        body.forEach(items::add);
        return items;
    }

    private URI resolve(String path, String query) {
        return URI.create(properties.getBaseUrl() + path + query);
    }

    private JsonNode send(HttpRequest.Builder builder) {
        HttpRequest request = builder
                .timeout(properties.getRequestTimeout())
                .header("Accept", "application/json")
                .build();
        HttpResponse<InputStream> response;
        try {
            response = httpClient.send(request, HttpResponse.BodyHandlers.ofInputStream());
        } catch (HttpTimeoutException ex) {
            throw new GarminException(GarminException.Code.TIMEOUT, null);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            throw new GarminException(GarminException.Code.NETWORK, null);
        } catch (IOException | RuntimeException ex) {
            throw new GarminException(GarminException.Code.NETWORK, null);
        }
        try (InputStream stream = response.body()) {
            int status = response.statusCode();
            if (status == 401 || status == 403) {
                throw new GarminException(GarminException.Code.UNAUTHORIZED, null);
            }
            if (status == 429) {
                throw new GarminException(GarminException.Code.RATE_LIMITED,
                        parseRetryAfter(response.headers().firstValue("Retry-After").orElse(null)));
            }
            if (status >= 300 && status < 400) {
                throw new GarminException(GarminException.Code.REDIRECT_BLOCKED, null);
            }
            if (status >= 500) {
                throw new GarminException(GarminException.Code.UPSTREAM_ERROR, null);
            }
            if (status < 200 || status >= 300) {
                throw new GarminException(GarminException.Code.BAD_RESPONSE, null);
            }
            byte[] bytes = stream.readNBytes(MAX_BODY_BYTES + 1);
            if (bytes.length > MAX_BODY_BYTES) {
                throw new GarminException(GarminException.Code.BAD_RESPONSE, null);
            }
            return objectMapper.readTree(new String(bytes, StandardCharsets.UTF_8));
        } catch (IOException ex) {
            throw new GarminException(GarminException.Code.BAD_RESPONSE, null);
        }
    }

    static Duration parseRetryAfter(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        Duration parsed;
        try {
            parsed = Duration.ofSeconds(Long.parseLong(value.trim()));
        } catch (NumberFormatException ex) {
            try {
                parsed = Duration.between(ZonedDateTime.now(),
                        ZonedDateTime.parse(value.trim(), DateTimeFormatter.RFC_1123_DATE_TIME));
            } catch (RuntimeException dateEx) {
                return null;
            }
        }
        if (parsed.isNegative()) {
            return Duration.ZERO;
        }
        return parsed.compareTo(MAX_RETRY_AFTER) > 0 ? MAX_RETRY_AFTER : parsed;
    }

    private static String firstText(JsonNode node, String... names) {
        for (String name : names) {
            JsonNode value = node.path(name);
            if (value.isTextual() && !value.asText().isBlank()) {
                return value.asText();
            }
        }
        return null;
    }
}
