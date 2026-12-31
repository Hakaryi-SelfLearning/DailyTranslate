package com.dailytranslate.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class StudyLogService {
    private static final ZoneOffset VN_OFFSET = ZoneOffset.ofHours(7);
    private final JdbcTemplate jdbc;

    public StudyLogService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public LocalDate todayVn() {
        return Instant.now().atOffset(VN_OFFSET).toLocalDate();
    }

    public String recordStudyDay(String userId, String studyDateOpt) {
        String dateStr = (studyDateOpt != null && !studyDateOpt.isBlank())
                ? LocalDate.parse(studyDateOpt.trim()).toString()
                : todayVn().toString();
        String now = Instant.now().toString();
        String uid = userId == null ? "" : userId;
        jdbc.update(
                """
                INSERT INTO user_study_logs (user_id, study_date, actions_count, updated_at)
                VALUES (?, ?, 1, ?)
                ON CONFLICT(user_id, study_date) DO UPDATE SET
                    actions_count = actions_count + 1,
                    updated_at = excluded.updated_at
                """,
                uid, dateStr, now
        );
        return dateStr;
    }

    public Map<String, Object> computeStreak(String userId) {
        String uid = userId == null ? "" : userId;
        List<String> dates = jdbc.queryForList(
                "SELECT study_date FROM user_study_logs WHERE user_id = ? ORDER BY study_date ASC",
                String.class, uid
        );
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
