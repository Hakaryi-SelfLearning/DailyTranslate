package com.dailytranslate.speaking.repository;

import com.dailytranslate.speaking.entity.SpeakingSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface SpeakingSessionRepository extends JpaRepository<SpeakingSession, String> {
    List<SpeakingSession> findTop30ByUserIdOrderByUpdatedAtDesc(String userId);
    Optional<SpeakingSession> findByIdAndUserId(String id, String userId);
    void deleteByIdAndUserId(String id, String userId);

    @Query("SELECT COALESCE(SUM(s.turnsCount), 0) FROM SpeakingSession s WHERE s.userId = :userId")
    long sumTurnsByUserId(@Param("userId") String userId);
}
