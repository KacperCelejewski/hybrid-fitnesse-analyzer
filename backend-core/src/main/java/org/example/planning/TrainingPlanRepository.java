package org.example.planning;

import org.example.user.User;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface TrainingPlanRepository extends JpaRepository<TrainingPlan, Long> {

    @EntityGraph(attributePaths = "sessions")
    Optional<TrainingPlan> findByUser(User user);

    @EntityGraph(attributePaths = "sessions")
    Optional<TrainingPlan> findByIdAndUser(Long id, User user);
}
