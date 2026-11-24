package org.example.planning;

import org.example.analytics.AnalyticsClient;
import org.example.analytics.AnalyticsClient.FitnessPoint;
import org.example.analytics.AnalyticsClient.ProjectionDay;
import org.example.analytics.AnalyticsClient.ProjectionPhase;
import org.example.analytics.AnalyticsClient.ProjectionQuality;
import org.example.training.TrainingSession;
import org.example.training.TrainingSessionRepository;
import org.example.user.User;
import org.example.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

@Service
public class PlanProjectionService {

    private static final int HISTORY_DAYS = 84;
    private static final int DISPLAY_HISTORY_DAYS = 14;
    private static final int RECOVERY_HISTORY_BLOCK_DAYS = 14;
    private static final int MIN_LOGGED_DAYS_PER_BLOCK = 4;

    private final UserRepository users;
    private final TrainingPlanRepository plans;
    private final TrainingSessionRepository sessions;
    private final AnalyticsClient analytics;

    public PlanProjectionService(UserRepository users, TrainingPlanRepository plans,
                                 TrainingSessionRepository sessions, AnalyticsClient analytics) {
        this.users = users;
        this.plans = plans;
        this.sessions = sessions;
        this.analytics = analytics;
    }

    public PlanProjectionResponse get(String email, Long planId) {
        User user = users.findByEmail(email).orElseThrow(PlanProjectionService::notFound);
        TrainingPlan plan = plans.findByIdAndUser(planId, user).orElseThrow(PlanProjectionService::notFound);
        Instant now = Instant.now();
        LocalDate today = now.atZone(ZoneId.of(plan.getTimeZone())).toLocalDate();
        LocalDate first = today.minusDays(HISTORY_DAYS - 1);
        LocalDate planEnd = plan.getStartDate().plusDays(6);
        Map<LocalDate, List<TrainingSession>> history = sessions.findByUserAndDateBetween(user, first, today)
                .stream().collect(Collectors.groupingBy(TrainingSession::getDate));

        List<ProjectionDay> days = new ArrayList<>();
        List<String> warnings = new ArrayList<>();
        for (LocalDate date = first; !date.isAfter(today); date = date.plusDays(1)) {
            days.add(actualDay(date, history.getOrDefault(date, List.of())));
        }
        if (days.stream().anyMatch(day -> day.quality() == ProjectionQuality.HISTORY_GAP)) {
            warnings.add("HISTORY_GAPS");
        }
        if (days.stream().anyMatch(day -> day.quality() == ProjectionQuality.MISSING_RPE)) {
            warnings.add("MISSING_RPE");
        }
        boolean recoveryHistoryMature = hasMatureRecoveryHistory(days);
        for (LocalDate date = today.plusDays(1); !date.isAfter(planEnd); date = date.plusDays(1)) {
            days.add(forecastDay(plan, date));
        }

        AnalyticsClient.ProjectionResult result = analytics.project(days);
        List<PlanProjectionResponse.Point> visible = new ArrayList<>();
        for (int index = HISTORY_DAYS - DISPLAY_HISTORY_DAYS; index < days.size(); index++) {
            ProjectionDay day = days.get(index);
            FitnessPoint point = result.points().get(index);
            visible.add(new PlanProjectionResponse.Point(day.date(), day.phase(), day.loadAu(),
                    point.ctl(), point.atl(), point.tsb(), day.quality()));
        }
        if (planEnd.isAfter(today)) {
            visible.add(new PlanProjectionResponse.Point(planEnd.plusDays(1), ProjectionPhase.AFTER_PLAN,
                    null, null, null, result.nextTsb(), null));
        }
        return new PlanProjectionResponse(plan.getId(), plan.getUpdatedAt(), plan.getTimeZone(), now,
                "banister-srpe-v1", history.isEmpty(), recoveryHistoryMature, warnings, visible);
    }

    private static boolean hasMatureRecoveryHistory(List<ProjectionDay> history) {
        // Require coverage throughout the model window. Unlogged days may be rest days.
        for (int end = history.size(); end > 0; end -= RECOVERY_HISTORY_BLOCK_DAYS) {
            int start = Math.max(0, end - RECOVERY_HISTORY_BLOCK_DAYS);
            long loggedDays = history.subList(start, end).stream()
                    .filter(day -> day.quality() == ProjectionQuality.KNOWN)
                    .count();
            if (loggedDays < MIN_LOGGED_DAYS_PER_BLOCK) {
                return false;
            }
        }
        return true;
    }

    private static ProjectionDay actualDay(LocalDate date, List<TrainingSession> sessions) {
        if (sessions.isEmpty()) {
            return new ProjectionDay(date, ProjectionPhase.ACTUAL, 0, ProjectionQuality.HISTORY_GAP);
        }
        double load = 0;
        boolean missing = false;
        for (TrainingSession session : sessions) {
            Double srpe = session.getSrpeAu();
            if (srpe == null) {
                missing = true;
            } else {
                load += srpe;
            }
        }
        return new ProjectionDay(date, ProjectionPhase.ACTUAL, load,
                missing ? ProjectionQuality.MISSING_RPE : ProjectionQuality.KNOWN);
    }

    private static ProjectionDay forecastDay(TrainingPlan plan, LocalDate date) {
        if (date.isBefore(plan.getStartDate())) {
            return new ProjectionDay(date, ProjectionPhase.FORECAST, 0, ProjectionQuality.UNSCHEDULED);
        }
        PlannedSession session = plan.sessionOn(date);
        return session == null
                ? new ProjectionDay(date, ProjectionPhase.FORECAST, 0, ProjectionQuality.PLANNED_REST)
                : new ProjectionDay(date, ProjectionPhase.FORECAST,
                        session.getDurationMin() * session.getTargetRpe(), ProjectionQuality.PLANNED_SESSION);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Training plan not found");
    }
}
