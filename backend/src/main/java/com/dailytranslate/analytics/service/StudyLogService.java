package com.dailytranslate.analytics.service;

import java.time.LocalDate;
import java.util.Map;

public interface StudyLogService {
    LocalDate todayVn();
    String recordStudyDay(String userId, String studyDateOpt);
    Map<String, Object> computeStreak(String userId);
}
