package com.dailytranslate.analytics.repository;

import com.dailytranslate.analytics.entity.StudyLog;
import org.springframework.data.jpa.repository.JpaRepository;

public interface StudyLogRepository extends JpaRepository<StudyLog, String> {
}
