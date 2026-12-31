package com.dailytranslate.analytics.service.impl;

import com.dailytranslate.analytics.repository.AnalyticsRepository;
import com.dailytranslate.analytics.service.StudyLogService;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;

@Service
public class StudyLogServiceImpl implements StudyLogService {
    private static final ZoneOffset VN_OFFSET = ZoneOffset.ofHours(7);
    private final AnalyticsRepository analyticsRepository;

    public StudyLogServiceImpl(AnalyticsRepository analyticsRepository) {
        this.analyticsRepository = analyticsRepository;
    }

    @Override
    public LocalDate todayVn() {
        return Instant.now().atOffset(VN_OFFSET).toLocalDate();
    }

    @Override
    public String recordStudyDay(String userId, String studyDateOpt) {
        String dateStr = (studyDateOpt != null && !studyDateOpt.isBlank())
                ? LocalDate.parse(studyDateOpt.trim()).toString()
                : todayVn().toString();
        String now = Instant.now().toString();
        String uid = userId == null ? "" : userId;
        analyticsRepository.upsertStudyLog(uid, dateStr, now);
        return dateStr;
    }

    @Override
    public Map<String, Object> computeStreak(String userId) {
        String uid = userId == null ? "" : userId;
        List<String> dates = analyticsRepository.findStudyDates(uid);
        LocalDate today = todayVn();
        TreeSet<LocalDate> dateSet = new TreeSet<>();
        for (String d : dates) {
            try {
                dateSet.add(LocalDate.parse(d));
            } catch (Exception ignored) {
                // ignore malformed dates
            }
        }

        int longest = 0;
        int run = 0;
        LocalDate prev = null;
        for (LocalDate d : dateSet) {
            if (prev != null && ChronoUnit.DAYS.between(prev, d) == 1) {
                run++;
            } else {
                run = 1;
            }
            longest = Math.max(longest, run);
            prev = d;
        }

        boolean studiedToday = dateSet.contains(today);
        LocalDate anchor = studiedToday ? today : today.minusDays(1);
        int current = 0;
        while (dateSet.contains(anchor)) {
            current++;
            anchor = anchor.minusDays(1);
        }

        List<String> sortedStr = dateSet.stream().map(LocalDate::toString).toList();
        return Map.of(
                "current_streak", current,
                "longest_streak", longest,
                "total_days", sortedStr.size(),
                "studied_today", studiedToday,
                "today", today.toString(),
                "studied_dates", sortedStr
        );
    }
}
