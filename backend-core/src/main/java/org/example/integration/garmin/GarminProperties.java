package org.example.integration.garmin;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.net.URI;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.ZoneId;

/** Keep the API key out of diagnostic output. */
@ConfigurationProperties("loadpace.garmin")
public class GarminProperties {

    private boolean enabled = false;
    private String apiKey = "";
    private Long ownerUserId;
    private String baseUrl = "https://personal.connectapi.garmin.com";
    private String tokenPath = "/personalapitoken-service/personal-api/personal-api-key/token";
    private String activitiesPath = "/activitylist-service/activities/search/activities";
    /** Test-only provider override. */
    private boolean allowCustomHost = false;
    private String zone = "Europe/Warsaw";
    private Duration pollInterval = Duration.ofMinutes(15);
    private Duration initialDelay = Duration.ofMinutes(1);
    private int windowDays = 7;
    private int maxPages = 3;
    private int pageSize = 20;
    private Duration connectTimeout = Duration.ofSeconds(5);
    private Duration requestTimeout = Duration.ofSeconds(15);

    /** Returns a safe error code, or null for valid configuration. */
    public String configurationProblem() {
        if (apiKey == null || apiKey.isBlank()) {
            return "MISSING_API_KEY";
        }
        if (ownerUserId == null) {
            return "MISSING_OWNER";
        }
        if (windowDays < 1 || windowDays > 30 || maxPages < 1 || maxPages > 10 || pageSize < 1 || pageSize > 100
                || pollInterval.compareTo(Duration.ofMinutes(1)) < 0) {
            return "INVALID_LIMITS";
        }
        try {
            ZoneId.of(zone);
            URI uri = URI.create(baseUrl);
            boolean official = "https".equals(uri.getScheme()) && uri.getHost() != null
                    && (uri.getHost().equals("garmin.com") || uri.getHost().endsWith(".garmin.com"));
            if (!official && !allowCustomHost) {
                return "UNOFFICIAL_HOST";
            }
        } catch (DateTimeException | IllegalArgumentException ex) {
            return "INVALID_CONFIGURATION";
        }
        return null;
    }

    public boolean isEnabled() { return enabled; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
    public String getApiKey() { return apiKey; }
    public void setApiKey(String apiKey) { this.apiKey = apiKey; }
    public Long getOwnerUserId() { return ownerUserId; }
    public void setOwnerUserId(Long ownerUserId) { this.ownerUserId = ownerUserId; }
    public String getBaseUrl() { return baseUrl; }
    public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
    public String getTokenPath() { return tokenPath; }
    public void setTokenPath(String tokenPath) { this.tokenPath = tokenPath; }
    public String getActivitiesPath() { return activitiesPath; }
    public void setActivitiesPath(String activitiesPath) { this.activitiesPath = activitiesPath; }
    public boolean isAllowCustomHost() { return allowCustomHost; }
    public void setAllowCustomHost(boolean allowCustomHost) { this.allowCustomHost = allowCustomHost; }
    public String getZone() { return zone; }
    public void setZone(String zone) { this.zone = zone; }
    public Duration getPollInterval() { return pollInterval; }
    public void setPollInterval(Duration pollInterval) { this.pollInterval = pollInterval; }
    public Duration getInitialDelay() { return initialDelay; }
    public void setInitialDelay(Duration initialDelay) { this.initialDelay = initialDelay; }
    public int getWindowDays() { return windowDays; }
    public void setWindowDays(int windowDays) { this.windowDays = windowDays; }
    public int getMaxPages() { return maxPages; }
    public void setMaxPages(int maxPages) { this.maxPages = maxPages; }
    public int getPageSize() { return pageSize; }
    public void setPageSize(int pageSize) { this.pageSize = pageSize; }
    public Duration getConnectTimeout() { return connectTimeout; }
    public void setConnectTimeout(Duration connectTimeout) { this.connectTimeout = connectTimeout; }
    public Duration getRequestTimeout() { return requestTimeout; }
    public void setRequestTimeout(Duration requestTimeout) { this.requestTimeout = requestTimeout; }
}
