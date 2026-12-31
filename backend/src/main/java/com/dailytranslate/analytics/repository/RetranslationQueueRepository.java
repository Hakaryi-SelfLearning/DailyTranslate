package com.dailytranslate.analytics.repository;

import com.dailytranslate.analytics.entity.RetranslationQueue;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface RetranslationQueueRepository extends JpaRepository<RetranslationQueue, Integer> {
    long countByUserIdAndCompletedFalse(String userId);
    long countByUserIdAndCompletedFalseAndDueAtLessThanEqual(String userId, String now);
    long countByUserIdAndStageGreaterThanOrUserIdAndCompletedTrue(String userId1, int stage, String userId2);
    List<RetranslationQueue> findByUserIdAndCompletedFalseOrderByDueAtAsc(String userId, Pageable pageable);
    List<RetranslationQueue> findByUserIdAndCompletedFalseAndDueAtLessThanEqualOrderByDueAtAsc(String userId, String now, Pageable pageable);
    Optional<RetranslationQueue> findByIdAndUserId(Integer id, String userId);
    Optional<RetranslationQueue> findByUserIdAndLessonIdAndSourceVi(String userId, int lessonId, String sourceVi);
}
