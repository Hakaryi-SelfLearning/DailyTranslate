package com.dailytranslate.flashcard.repository;

import com.dailytranslate.flashcard.entity.KnownVocab;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface KnownVocabRepository extends JpaRepository<KnownVocab, Integer> {
    List<KnownVocab> findByUserIdOrderByIdDesc(String userId);
    List<KnownVocab> findByUserIdOrderByIdDesc(String userId, Pageable pageable);
    Optional<KnownVocab> findByUserIdAndTermEn(String userId, String termEn);
    long countByUserId(String userId);
    int deleteByIdAndUserId(Integer id, String userId);
}
