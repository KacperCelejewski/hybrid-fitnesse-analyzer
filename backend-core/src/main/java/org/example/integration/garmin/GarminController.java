package org.example.integration.garmin;

import org.example.user.UserRepository;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/integrations/garmin")
public class GarminController {

    private final GarminSyncService syncService;
    private final UserRepository users;
    private final Clock clock;

    public GarminController(GarminSyncService syncService, UserRepository users, Clock clock) {
        this.syncService = syncService;
        this.users = users;
        this.clock = clock;
    }

    @GetMapping("/status")
    public GarminSyncService.Status status(Authentication auth) {
        requireOwner(auth);
        return syncService.status();
    }

    @PostMapping("/sync")
    public ResponseEntity<Map<String, Object>> sync(Authentication auth) {
        requireOwner(auth);
        GarminSyncService.TriggerResult result = syncService.requestSync();
        return switch (result) {
            case ACCEPTED -> ResponseEntity.accepted().body(Map.of("state", GarminSyncService.State.RUNNING));
            case BUSY -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("state", GarminSyncService.State.RUNNING));
            case DISABLED -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("state", GarminSyncService.State.DISABLED));
            case PAUSED -> ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("state", syncService.status().state(),
                            "problemCode", String.valueOf(syncService.status().problemCode())));
            case RATE_LIMITED -> {
                Instant next = syncService.status().nextAttemptAt();
                long seconds = next == null ? 60 : Math.max(1, Duration.between(clock.instant(), next).toSeconds());
                yield ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                        .header(HttpHeaders.RETRY_AFTER, String.valueOf(seconds))
                        .body(Map.of("state", syncService.status().state(), "retryAfterSeconds", seconds));
            }
        };
    }

    private void requireOwner(Authentication auth) {
        Long ownerId = syncService.ownerUserId();
        boolean owner = ownerId != null && users.findByEmail(auth.getName())
                .map(user -> ownerId.equals(user.getId())).orElse(false);
        if (!owner) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Forbidden");
        }
    }
}
