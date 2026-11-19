package org.example.training;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Optional;

public interface ImportedActivityRepository extends JpaRepository<ImportedActivity, Long> {

    boolean existsByUserIdAndSourceAndExternalActivityId(Long userId, SessionSource source, String externalActivityId);

    Optional<ImportedActivity> findByUserIdAndSourceAndExternalActivityId(
            Long userId, SessionSource source, String externalActivityId);

    @Modifying
    @Query("delete from ImportedActivity a where a.purgeAfter is not null and a.purgeAfter < :now")
    int purgeExpired(Instant now);
}
