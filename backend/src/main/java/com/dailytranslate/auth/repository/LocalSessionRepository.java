package com.dailytranslate.auth.repository;

import com.dailytranslate.auth.entity.LocalSession;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface LocalSessionRepository extends JpaRepository<LocalSession, String> {

    @Query("SELECT s FROM LocalSession s JOIN FETCH s.user WHERE s.tokenHash = :tokenHash")
    Optional<LocalSession> findByTokenHashWithUser(@Param("tokenHash") String tokenHash);
}
