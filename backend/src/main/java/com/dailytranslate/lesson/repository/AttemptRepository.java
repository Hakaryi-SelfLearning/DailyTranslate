package com.dailytranslate.lesson.repository;

import com.dailytranslate.lesson.entity.Attempt;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface AttemptRepository extends JpaRepository<Attempt, Integer> {
    List<Attempt> findByLessonIdOrderByIdAsc(Integer lessonId);

    boolean existsByLessonIdAndRoundAndTargetSentenceAndCreatedAt(
            Integer lessonId, int round, String targetSentence, String createdAt
    );

    @Query("SELECT att FROM Attempt att JOIN FETCH att.lesson l JOIN FETCH l.article a WHERE a.userId = :userId ORDER BY att.id ASC")
    List<Attempt> findAllByUserIdOrderByIdAsc(@Param("userId") String userId);

    @Query("SELECT att FROM Attempt att JOIN FETCH att.lesson l JOIN FETCH l.article a WHERE a.userId = :userId ORDER BY att.id DESC")
    List<Attempt> findRecentByUserId(@Param("userId") String userId, Pageable pageable);

    @Query("SELECT att FROM Attempt att JOIN att.lesson l JOIN l.article a WHERE att.round = 2 AND a.userId = :userId")
    List<Attempt> findRound2ByUserId(@Param("userId") String userId);
}
