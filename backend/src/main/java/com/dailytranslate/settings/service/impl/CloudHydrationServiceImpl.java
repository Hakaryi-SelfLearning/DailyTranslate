package com.dailytranslate.settings.service.impl;

import com.dailytranslate.common.config.DbHelper;
import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.service.CloudHydrationService;
import com.dailytranslate.settings.service.SettingsService;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Restores persisted user data from Supabase cloud tables into the ephemeral local SQLite DB
 * once per user per process lifetime (mirrors Python backend hydration behavior on Render).
 */
@Service
public class CloudHydrationServiceImpl implements CloudHydrationService {
    private final JdbcTemplate jdbc;
    private final SettingsService settingsService;
    private final SupabaseClient supabaseClient;

    private final Set<String> streakSyncedUsers = ConcurrentHashMap.newKeySet();
    private final Set<String> attemptsSyncedUsers = ConcurrentHashMap.newKeySet();
    private final Set<String> flashcardsSyncedUsers = ConcurrentHashMap.newKeySet();
    private final Set<String> speakingSyncedUsers = ConcurrentHashMap.newKeySet();

    public CloudHydrationServiceImpl(
            JdbcTemplate jdbc,
            SettingsService settingsService,
            SupabaseClient supabaseClient
    ) {
        this.jdbc = jdbc;
        this.settingsService = settingsService;
        this.supabaseClient = supabaseClient;
    }

    private boolean isSkipped(String uid) {
        return uid == null || uid.startsWith("guest_");
    }

    @Override
    public void hydrateStudyLogs(String uid) {
        if (isSkipped(uid) || streakSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchStudyLogs(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        String now = Instant.now().toString();
        for (Map<String, Object> row : remote) {
            String studyDate = str(row.get("study_date")).trim();
            if (studyDate.isEmpty()) continue;
            try {
                LocalDate.parse(studyDate);
            } catch (Exception ignored) {
                continue;
            }
            int actions = Math.max(1, toInt(row.get("actions_count"), 1));
            String updatedAt = nonBlank(str(row.get("updated_at")), now);
            jdbc.update(
                    """
                    INSERT INTO user_study_logs (user_id, study_date, actions_count, updated_at)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(user_id, study_date) DO UPDATE SET
                        actions_count = MAX(actions_count, excluded.actions_count),
                        updated_at = excluded.updated_at
                    """,
                    uid, studyDate, actions, updatedAt
            );
        }
        streakSyncedUsers.add(uid);
    }

    @Override
    public void hydrateAttempts(String uid) {
        if (isSkipped(uid) || attemptsSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchAttempts(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        if (!remote.isEmpty()) {
            List<Map<String, Object>> lessonRows = jdbc.queryForList(
                    "SELECT l.id, l.status, a.title FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?",
                    uid
            );
            Map<String, int[]> titleToLesson = new HashMap<>();
            Map<Integer, String> lessonStatus = new HashMap<>();
            for (Map<String, Object> r : lessonRows) {
                String key = str(r.get("title")).trim().toLowerCase(Locale.ROOT);
                int lid = ((Number) r.get("id")).intValue();
                titleToLesson.put(key, new int[]{lid});
                lessonStatus.put(lid, nonBlank(str(r.get("status")), "new"));
            }

            Map<Integer, String> statusUpdates = new HashMap<>();
            for (Map<String, Object> row : remote) {
                String titleKey = str(row.get("lesson_title")).trim().toLowerCase(Locale.ROOT);
                int[] info = titleToLesson.get(titleKey);
                if (info == null) continue;
                int lessonId = info[0];
                int round = toInt(row.get("round"), 1);
                String targetSent = str(row.get("target_sentence")).trim();
                String createdAt = normalizeIsoTimestamp(str(row.get("created_at")).trim());
                if (createdAt.isEmpty()) continue;

                Integer exists = jdbc.queryForObject(
                        "SELECT COUNT(*) FROM attempts WHERE lesson_id = ? AND round = ? AND target_sentence = ? AND created_at = ?",
                        Integer.class, lessonId, round, targetSent, createdAt
                );
                if (exists == null || exists == 0) {
                    jdbc.update(
                            """
                            INSERT INTO attempts (
                                lesson_id, round, user_translation, mqm_errors_json,
                                score_summary_json, native_polish, reference_translation,
                                target_sentence, created_at
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            lessonId,
                            round,
                            str(row.get("user_translation")),
                            nonBlank(str(row.get("mqm_errors_json")), "[]"),
                            nonBlank(str(row.get("score_summary_json")), "{}"),
                            str(row.get("native_polish")),
                            str(row.get("reference_translation")),
                            targetSent,
                            createdAt
                    );
                }
                String cur = statusUpdates.getOrDefault(lessonId, lessonStatus.getOrDefault(lessonId, "new"));
                if (round >= 2 && !"completed".equals(cur)) {
                    statusUpdates.put(lessonId, "completed");
                } else if (round == 1 && "new".equals(cur)) {
                    statusUpdates.put(lessonId, "drafting");
                }
            }
            statusUpdates.forEach((lid, st) -> jdbc.update("UPDATE lessons SET status = ? WHERE id = ?", st, lid));
        }
        attemptsSyncedUsers.add(uid);
    }

    @Override
    public void hydrateFlashcards(String uid) {
        if (isSkipped(uid) || flashcardsSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchFlashcards(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        if (!remote.isEmpty()) {
            List<Map<String, Object>> lessonRows = jdbc.queryForList(
                    "SELECT l.id, a.title FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?",
                    uid
            );
            Map<String, Integer> titleToLesson = new HashMap<>();
            for (Map<String, Object> r : lessonRows) {
                titleToLesson.put(str(r.get("title")).trim().toLowerCase(Locale.ROOT), ((Number) r.get("id")).intValue());
            }
            Integer fallbackLessonId = null;
            String now = Instant.now().toString();
            for (Map<String, Object> row : remote) {
                String backEn = str(row.get("back_en")).trim();
                String frontVi = str(row.get("front_vi")).trim();
                if (backEn.isEmpty() || frontVi.isEmpty()) continue;

                Integer exists = jdbc.queryForObject(
                        """
                        SELECT COUNT(*) FROM flashcards f
                        JOIN lessons l ON l.id = f.lesson_id
                        JOIN articles a ON a.id = l.article_id
                        WHERE LOWER(TRIM(f.back_en)) = LOWER(?) AND a.user_id = ?
                        """,
                        Integer.class, backEn, uid
                );
                if (exists != null && exists > 0) continue;

                String titleKey = str(row.get("lesson_title")).trim().toLowerCase(Locale.ROOT);
                Integer targetLessonId = titleToLesson.get(titleKey);
                if (targetLessonId == null) {
                    if (fallbackLessonId == null) {
                        fallbackLessonId = getOrCreateQuickTranslateLesson(uid, now);
                    }
                    targetLessonId = fallbackLessonId;
                }
                int ankiSynced = Boolean.TRUE.equals(row.get("anki_synced")) || toInt(row.get("anki_synced"), 0) != 0 ? 1 : 0;
                jdbc.update(
                        """
                        INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        uid, targetLessonId, frontVi, backEn,
                        str(row.get("pos")).trim(), str(row.get("note")).trim(),
                        ankiSynced, nonBlank(str(row.get("created_at")).trim(), now)
                );
            }
        }
        flashcardsSyncedUsers.add(uid);
    }

    @Override
    public void hydrateSpeakingSessions(String uid) {
        if (isSkipped(uid) || speakingSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchSpeakingSessions(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        String now = Instant.now().toString();
        for (Map<String, Object> row : remote) {
            String sid = str(row.get("id")).trim();
            if (sid.isEmpty()) continue;
            int interval = toInt(row.get("eval_interval"), 3);
            if (interval != 3 && interval != 5 && interval != 7) interval = 3;
            jdbc.update(
                    """
                    INSERT INTO speaking_sessions (
                        id, user_id, topic, level, eval_interval, turns_count,
                        messages_json, evaluations_json, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        topic = excluded.topic,
                        level = excluded.level,
                        eval_interval = excluded.eval_interval,
                        turns_count = MAX(speaking_sessions.turns_count, excluded.turns_count),
                        messages_json = CASE
                            WHEN excluded.turns_count >= speaking_sessions.turns_count
                            THEN excluded.messages_json
                            ELSE speaking_sessions.messages_json
                        END,
                        evaluations_json = CASE
                            WHEN excluded.turns_count >= speaking_sessions.turns_count
                            THEN excluded.evaluations_json
                            ELSE speaking_sessions.evaluations_json
                        END,
                        updated_at = MAX(speaking_sessions.updated_at, excluded.updated_at)
                    """,
                    sid, uid,
                    nonBlank(str(row.get("topic")), "Giao tiếp hằng ngày"),
                    nonBlank(str(row.get("level")), "A2-B1"),
                    interval,
                    toInt(row.get("turns_count"), 0),
                    nonBlank(str(row.get("messages_json")), "[]"),
                    nonBlank(str(row.get("evaluations_json")), "[]"),
                    nonBlank(str(row.get("created_at")), now),
                    nonBlank(str(row.get("updated_at")), now)
            );
        }
        speakingSyncedUsers.add(uid);
    }

    @Override
    public void hydrateAll(String uid) {
        hydrateStudyLogs(uid);
        hydrateAttempts(uid);
        hydrateFlashcards(uid);
        hydrateSpeakingSessions(uid);
    }

    private int getOrCreateQuickTranslateLesson(String uid, String now) {
        List<Integer> ids = jdbc.queryForList(
                "SELECT l.id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.source_name = 'Dịch Nhanh' AND a.user_id = ? LIMIT 1",
                Integer.class, uid
        );
        if (!ids.isEmpty()) return ids.get(0);
        int artId = DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, created_at) VALUES (?, 'Từ vựng Dịch Nhanh (Anh ↔ Việt)', 'Dịch Nhanh', '', 'DailyTranslate', 'Kho từ vựng lưu từ trang Dịch Nhanh.', 0, ?)",
                uid, now
        );
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO lessons (article_id, topic_domain, topic_register, status, created_at) VALUES (?, 'Dịch Nhanh', 'casual', 'completed', ?)",
                artId, now
        );
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private String nonBlank(String s, String fallback) {
        return (s == null || s.isBlank()) ? fallback : s;
    }

    private String normalizeIsoTimestamp(String ts) {
        if (ts == null || ts.isBlank()) return "";
        String norm = ts.replace(" ", "T");
        if (norm.endsWith("+00")) {
            norm = norm + ":00";
        }
        return norm;
    }

    private int toInt(Object o, int fallback) {
        if (o instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(o).trim());
        } catch (Exception ignored) {
            return fallback;
        }
    }
}
