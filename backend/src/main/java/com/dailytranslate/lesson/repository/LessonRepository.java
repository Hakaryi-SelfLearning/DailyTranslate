package com.dailytranslate.lesson.repository;

import com.dailytranslate.lesson.entity.Lesson;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface LessonRepository extends JpaRepository<Lesson, Integer> {

    @Query("SELECT l FROM Lesson l JOIN FETCH l.article a WHERE a.sourceName <> 'Dịch Nhanh' AND a.userId = :userId ORDER BY l.id DESC")
    List<Lesson> findLibraryLessonsByUserId(@Param("userId") String userId);

    @Query("SELECT l FROM Lesson l JOIN FETCH l.article a WHERE a.userId = :userId")
    List<Lesson> findAllByUserIdWithArticle(@Param("userId") String userId);

    @Query("SELECT l FROM Lesson l JOIN FETCH l.article a WHERE l.id = :lessonId AND a.userId = :userId")
    Optional<Lesson> findByIdAndUserIdWithArticle(@Param("lessonId") Integer lessonId, @Param("userId") String userId);

    @Query("SELECT l FROM Lesson l JOIN FETCH l.article a WHERE a.sourceName = 'Dịch Nhanh' AND a.userId = :userId ORDER BY l.id ASC")
    List<Lesson> findQuickTranslateLessonsByUserId(@Param("userId") String userId);

    @Query("SELECT l FROM Lesson l JOIN FETCH l.article a WHERE a.sourceName = 'Bài học mẫu' OR a.userId = '' ORDER BY l.id DESC")
    List<Lesson> findPublicLessons(Pageable pageable);

    @Query("SELECT l FROM Lesson l JOIN FETCH l.article a WHERE l.id = :lessonId")
    Optional<Lesson> findPublicLessonById(@Param("lessonId") Integer lessonId);

    long countByStatusAndArticleUserId(String status, String userId);
    long countByStatusAndArticleUserIdAndArticleSourceNameNot(String status, String userId, String sourceName);
    long countByArticleUserId(String userId);
    long countByArticleUserIdAndArticleSourceNameNot(String userId, String sourceName);
}
