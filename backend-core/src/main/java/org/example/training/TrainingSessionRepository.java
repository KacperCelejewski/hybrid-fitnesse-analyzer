package org.example.training;

import jakarta.persistence.LockModeType;
import org.example.user.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface TrainingSessionRepository extends JpaRepository<TrainingSession, Long> {

    List<TrainingSession> findByUserOrderByDateDescIdDesc(User user);

    List<TrainingSession> findByUserAndDateBetween(User user, LocalDate start, LocalDate end);

    Optional<TrainingSession> findByIdAndUser(Long id, User user);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select session from TrainingSession session where session.id = :id and session.user = :user")
    Optional<TrainingSession> findOwnedSessionForUpdate(Long id, User user);
}
