package com.dailytranslate.flashcard.repository;

import com.dailytranslate.flashcard.entity.Flashcard;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface FlashcardRepository extends JpaRepository<Flashcard, Integer> {

    @Query("SELECT f FROM Flashcard f JOIN FETCH f.lesson l JOIN FETCH l.article a WHERE a.userId = :userId ORDER BY f.id DESC")
    List<Flashcard> findByUserIdWithLesson(@Param("userId") String userId);

    @Query("SELECT f FROM Flashcard f JOIN FETCH f.lesson l JOIN FETCH l.article a WHERE f.ankiSynced = false AND a.userId = :userId")
    List<Flashcard> findUnsyncedAnkiByUserId(@Param("userId") String userId);

    @Query("SELECT f FROM Flashcard f JOIN FETCH f.lesson l JOIN FETCH l.article a WHERE LOWER(TRIM(f.backEn)) = LOWER(:backEn) AND a.userId = :userId ORDER BY f.id ASC")
    List<Flashcard> findByBackEnIgnoreCaseAndUserId(@Param("backEn") String backEn, @Param("userId") String userId);

    @Query("SELECT f FROM Flashcard f JOIN FETCH f.lesson l JOIN FETCH l.article a WHERE f.id = :cardId AND a.userId = :userId")
    Optional<Flashcard> findByIdAndUserId(@Param("cardId") Integer cardId, @Param("userId") String userId);

    @Query("SELECT COUNT(f) FROM Flashcard f JOIN f.lesson l JOIN l.article a WHERE a.userId = :userId")
    long countByLessonArticleUserId(@Param("userId") String userId);

    @Modifying
    @Query("DELETE FROM Flashcard f WHERE f.lesson.id IN (SELECT l.id FROM Lesson l WHERE l.article.userId = :userId)")
    int deleteAllByArticleUserId(@Param("userId") String userId);
}
