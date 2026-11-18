package org.example.planning;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.MapKeyColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import org.example.user.User;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Map;

@Entity
@Table(name = "training_plans")
public class TrainingPlan {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "time_zone", nullable = false, length = 64)
    private String timeZone;

    @Column(name = "generated_at", nullable = false)
    private Instant generatedAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @ElementCollection
    @CollectionTable(name = "planned_sessions", joinColumns = @JoinColumn(name = "plan_id"),
            uniqueConstraints = @UniqueConstraint(columnNames = {"plan_id", "session_date"}))
    @MapKeyColumn(name = "session_date")
    private Map<LocalDate, PlannedSession> sessions = new HashMap<>();

    protected TrainingPlan() {
    }

    TrainingPlan(User user) {
        this.user = user;
    }

    void replaceWeek(LocalDate startDate, String timeZone, Map<LocalDate, PlannedSession> sessions, Instant now) {
        this.startDate = startDate;
        this.timeZone = timeZone;
        this.sessions.clear();
        this.sessions.putAll(sessions);
        markUpdated(now);
        this.generatedAt = this.updatedAt;
    }

    void changeSession(LocalDate date, PlannedSession session, Instant now) {
        if (session == null) {
            sessions.remove(date);
        } else {
            sessions.put(date, session);
        }
        markUpdated(now);
    }

    private void markUpdated(Instant now) {
        Instant revision = now.truncatedTo(ChronoUnit.MICROS);
        updatedAt = updatedAt == null || revision.isAfter(updatedAt)
                ? revision : updatedAt.plus(1, ChronoUnit.MICROS);
    }

    public Long getId() {
        return id;
    }

    public LocalDate getStartDate() {
        return startDate;
    }

    public String getTimeZone() {
        return timeZone;
    }

    public Instant getGeneratedAt() {
        return generatedAt;
    }

    public Instant getUpdatedAt() {
        return updatedAt;
    }

    public PlannedSession sessionOn(LocalDate date) {
        return sessions.get(date);
    }
}
