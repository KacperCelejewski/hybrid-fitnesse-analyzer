package org.example.planning;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import org.example.training.SportType;

@Embeddable
public class PlannedSession {

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SportType type;

    @Column(name = "duration_min", nullable = false)
    private int durationMin;

    @Column(name = "target_rpe", nullable = false)
    private int targetRpe;

    protected PlannedSession() {
    }

    PlannedSession(SportType type, int durationMin, int targetRpe) {
        this.type = type;
        this.durationMin = durationMin;
        this.targetRpe = targetRpe;
    }

    public SportType getType() {
        return type;
    }

    public int getDurationMin() {
        return durationMin;
    }

    public int getTargetRpe() {
        return targetRpe;
    }
}
