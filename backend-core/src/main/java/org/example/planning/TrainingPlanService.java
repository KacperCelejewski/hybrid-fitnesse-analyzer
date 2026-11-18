package org.example.planning;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.example.training.SportType;
import org.example.user.TrainingGoal;
import org.example.user.TrainingLevel;
import org.example.user.User;
import org.example.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class TrainingPlanService {

    private final UserRepository users;
    private final TrainingPlanRepository plans;

    public TrainingPlanService(UserRepository users, TrainingPlanRepository plans) {
        this.users = users;
        this.plans = plans;
    }

    @Transactional(readOnly = true)
    public TrainingPlanResponse current(String email) {
        User user = users.findByEmail(email).orElseThrow(TrainingPlanService::notFound);
        return TrainingPlanResponse.from(plans.findByUser(user).orElseThrow(TrainingPlanService::notFound));
    }

    @Transactional
    public TrainingPlanResponse generate(String email, GeneratePlanRequest request) {
        User user = users.findByEmailForUpdate(email).orElseThrow(TrainingPlanService::notFound);
        TrainingGoal goal = user.getTrainingGoal();
        TrainingLevel level = user.getTrainingLevel();
        if (goal == null || level == null) {
            throw new IllegalArgumentException("Set a training goal and level in your profile first.");
        }
        if (!ZoneId.getAvailableZoneIds().contains(request.timeZone())) {
            throw new IllegalArgumentException("Choose a valid IANA time zone.");
        }

        Instant now = Instant.now();
        LocalDate today = now.atZone(ZoneId.of(request.timeZone())).toLocalDate();
        LocalDate start = request.startDate() == null ? today.plusDays(1) : request.startDate();
        if (!start.isAfter(today) || start.isAfter(today.plusDays(7))) {
            throw new IllegalArgumentException("Choose a start date within the next seven days.");
        }
        List<LocalDate> dates = request.availableDates().stream().distinct().sorted().toList();
        if (dates.size() != request.availableDates().size()
                || dates.getFirst().isBefore(start) || dates.getLast().isAfter(start.plusDays(6))) {
            throw new IllegalArgumentException("Choose distinct training dates within the plan week.");
        }

        Map<LocalDate, PlannedSession> sessions = new LinkedHashMap<>();
        boolean strengthFirst = goal == TrainingGoal.STRENGTH_FOCUS;
        for (int index = 0; index < dates.size(); index++) {
            boolean strength = (index % 2 == 0) == strengthFirst;
            int minutes = strength ? 30 : 25;
            if (level == TrainingLevel.REGULAR) {
                minutes += 10;
            }
            if ((strength && goal == TrainingGoal.STRENGTH_FOCUS) || (!strength && goal == TrainingGoal.RUN_FOCUS)) {
                minutes += 5;
            }
            SportType type = strength ? SportType.STRENGTH : SportType.RUN;
            sessions.put(dates.get(index), new PlannedSession(type, minutes, strength ? 5 : 4));
        }

        TrainingPlan plan = plans.findByUser(user).orElseGet(() -> new TrainingPlan(user));
        plan.replaceWeek(start, request.timeZone(), sessions, now);
        return TrainingPlanResponse.from(plans.save(plan));
    }

    @Transactional
    public TrainingPlanResponse updateDay(String email, Long id, LocalDate date, ObjectNode changes) {
        User user = users.findByEmailForUpdate(email).orElseThrow(TrainingPlanService::notFound);
        TrainingPlan plan = plans.findByIdAndUser(id, user).orElseThrow(TrainingPlanService::notFound);
        Instant now = Instant.now();
        LocalDate today = now.atZone(ZoneId.of(plan.getTimeZone())).toLocalDate();
        if (!date.isAfter(today) || date.isBefore(plan.getStartDate()) || date.isAfter(plan.getStartDate().plusDays(6))) {
            throw new IllegalArgumentException("Choose a future date within this plan.");
        }
        PlannedSession current = plan.sessionOn(date);
        if (current == null) {
            throw new IllegalArgumentException("Only a scheduled session can be edited.");
        }

        if (changes.size() == 1 && changes.has("session") && changes.get("session").isNull()) {
            plan.changeSession(date, null, now);
        } else {
            changes.fieldNames().forEachRemaining(name -> {
                if (!name.equals("durationMin") && !name.equals("targetRpe")) {
                    throw new IllegalArgumentException("Edit duration and target RPE, or change the day to rest.");
                }
            });
            if (changes.isEmpty()) {
                throw new IllegalArgumentException("Provide a change to the scheduled session.");
            }
            int duration = updatedValue(changes.get("durationMin"), current.getDurationMin(), 180, "Duration");
            int rpe = updatedValue(changes.get("targetRpe"), current.getTargetRpe(), 10, "Target RPE");
            plan.changeSession(date, new PlannedSession(current.getType(), duration, rpe), now);
        }
        return TrainingPlanResponse.from(plan);
    }

    private static int updatedValue(JsonNode value, int previous, int max, String label) {
        if (value == null) {
            return previous;
        }
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.intValue() < 1 || value.intValue() > max) {
            throw new IllegalArgumentException(label + " must be a whole number from 1 to " + max + ".");
        }
        return value.intValue();
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Training plan not found");
    }
}
