package com.dailytranslate.analytics.repository;

import com.dailytranslate.analytics.entity.ErrorPatternCache;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ErrorPatternCacheRepository extends JpaRepository<ErrorPatternCache, String> {
}
