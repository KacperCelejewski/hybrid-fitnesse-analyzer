package org.example.integration.garmin;

import java.time.Duration;

/** Provider failure carrying only a safe code; never the provider's body, headers or credentials. */
public class GarminException extends RuntimeException {

    public enum Code {
        UNAUTHORIZED, RATE_LIMITED, UPSTREAM_ERROR, TIMEOUT, NETWORK, BAD_RESPONSE, REDIRECT_BLOCKED
    }

    private final Code code;
    private final Duration retryAfter;

    public GarminException(Code code, Duration retryAfter) {
        super(code.name(), null, false, false);
        this.code = code;
        this.retryAfter = retryAfter;
    }

    public Code code() {
        return code;
    }

    public Duration retryAfter() {
        return retryAfter;
    }
}
