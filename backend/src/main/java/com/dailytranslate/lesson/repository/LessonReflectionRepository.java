package com.dailytranslate.lesson.repository;

import com.dailytranslate.lesson.entity.LessonReflection;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface LessonReflectionRepository extends JpaRepository<LessonReflection, Integer> {
    List<LessonReflection> findByLessonIdAndUserIdOrderByIdDesc(Integer lessonId, String userId);
    long countByUserId(String userId);

    @Query("SELECT r FROM LessonReflection r JOIN FETCH r.lesson l JOIN FETCH l.article a WHERE r.userId = :userId ORDER BY r.id DESC")
    List<LessonReflection> findRecentByUserIdWithArticle(@Param("userId") String userId, Pageable pageable);
}
