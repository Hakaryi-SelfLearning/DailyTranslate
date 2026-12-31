package com.dailytranslate.lesson.repository;

import com.dailytranslate.lesson.entity.RssSource;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface RssSourceRepository extends JpaRepository<RssSource, Integer> {
    long countByUserId(String userId);
    List<RssSource> findByUserIdOrderByIdAsc(String userId);
    List<RssSource> findByAutoFetchTrueAndUserIdOrderByIdAsc(String userId);
    Optional<RssSource> findByUserIdAndUrl(String userId, String url);
    Optional<RssSource> findByIdAndUserId(Integer id, String userId);
    void deleteByIdAndUserId(Integer id, String userId);
}
