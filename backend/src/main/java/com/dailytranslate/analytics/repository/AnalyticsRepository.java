package com.dailytranslate.analytics.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Repository
public class AnalyticsRepository {
    private final JdbcTemplate jdbc;

    public AnalyticsRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public void upsertStudyLog(String uid, String dateStr, String now) {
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
    }

    public List<String> findStudyDates(String uid) {
        return jdbc.queryForList(
                "SELECT study_date FROM user_study_logs WHERE user_id = ? ORDER BY study_date ASC",
                String.class, uid
        );
    }

    public List<Map<String, Object>> findUserProfile(String scope) {
        return jdbc.queryForList("SELECT * FROM user_profiles WHERE user_id = ?", scope);
    }

    public void upsertUserProfile(String scope, String displayName, String bio, String cefr, int goal, String emoji, String now) {
        jdbc.update(
                "INSERT INTO user_profiles (user_id, display_name, bio, target_cefr, daily_goal_minutes, avatar_emoji, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) " +
                        "ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name, bio = excluded.bio, target_cefr = excluded.target_cefr, daily_goal_minutes = excluded.daily_goal_minutes, avatar_emoji = excluded.avatar_emoji, updated_at = excluded.updated_at",
                scope, displayName, bio, cefr, goal, emoji, now
        );
    }

    public Map<String, String> findUnlockedAchievements(String scope) {
        Map<String, String> unlockedMap = new HashMap<>();
        jdbc.query("SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ?", rs -> {
            unlockedMap.put(rs.getString("achievement_id"), rs.getString("unlocked_at"));
        }, scope);
        return unlockedMap;
    }

    public void insertAchievement(String scope, String achievementId, String now) {
        jdbc.update("INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)", scope, achievementId, now);
    }

    public int countCompletedLessons(String uid, boolean excludeQuickTranslate) {
        String sql = excludeQuickTranslate
                ? "SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.status = 'completed' AND a.user_id = ? AND a.source_name != 'Dịch Nhanh'"
                : "SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.status = 'completed' AND a.user_id = ?";
        return count(sql, uid);
    }

    public int countTotalLessons(String uid, boolean excludeQuickTranslate) {
        String sql = excludeQuickTranslate
                ? "SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ? AND a.source_name != 'Dịch Nhanh'"
                : "SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?";
        return count(sql, uid);
    }

    public int countFlashcards(String uid) {
        return count("SELECT COUNT(*) FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?", uid);
    }

    public int countReflections(String uid) {
        return count("SELECT COUNT(*) FROM lesson_reflections WHERE user_id = ?", uid);
    }

    public int countKnownVocab(String uid) {
        return count("SELECT COUNT(*) FROM known_vocab WHERE user_id = ?", uid);
    }

    public int countRetranslationPassed(String uid) {
        return count("SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND (stage > 0 OR completed = 1)", uid);
    }

    public int sumSpeakingTurns(String uid) {
        return count("SELECT COALESCE(SUM(turns_count), 0) FROM speaking_sessions WHERE user_id = ?", uid);
    }

    public List<Map<String, Object>> findRound2Scores(String uid) {
        return jdbc.queryForList(
                "SELECT att.score_summary_json, att.independence_score FROM attempts att JOIN lessons l ON l.id = att.lesson_id JOIN articles a ON a.id = l.article_id WHERE att.round = 2 AND a.user_id = ?",
                uid
        );
    }

    public List<Map<String, Object>> findAllAttempts(String uid) {
        return jdbc.queryForList(
                "SELECT att.*, a.title AS lesson_title FROM attempts att JOIN lessons l ON l.id = att.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ? ORDER BY att.id ASC",
                uid
        );
    }

    public List<Map<String, Object>> findRecentErrors(String uid) {
        return jdbc.queryForList(
                "SELECT att.mqm_errors_json, a.title AS lesson_title FROM attempts att JOIN lessons l ON l.id = att.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ? ORDER BY att.id DESC LIMIT 30",
                uid
        );
    }

    public List<Map<String, Object>> findRecentReflections(String uid) {
        return jdbc.queryForList(
                "SELECT r.*, a.title AS lesson_title FROM lesson_reflections r JOIN lessons l ON l.id = r.lesson_id JOIN articles a ON a.id = l.article_id WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 10",
                uid
        );
    }

    public List<Map<String, Object>> findErrorPatternCache(String uid) {
        return jdbc.queryForList("SELECT * FROM error_pattern_cache WHERE user_id = ?", uid);
    }

    public void upsertErrorPatternCache(String uid, String patternsJson, String summaryVi, int analyzedCount, String now) {
        jdbc.update(
                "INSERT INTO error_pattern_cache (user_id, patterns_json, summary_vi, analyzed_error_count, updated_at) VALUES (?, ?, ?, ?, ?) " +
                        "ON CONFLICT(user_id) DO UPDATE SET patterns_json = excluded.patterns_json, summary_vi = excluded.summary_vi, analyzed_error_count = excluded.analyzed_error_count, updated_at = excluded.updated_at",
                uid, patternsJson, summaryVi, analyzedCount, now
        );
    }

    public int countPendingRetranslations(String uid) {
        return count("SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND completed = 0", uid);
    }

    public int countDueRetranslations(String uid, String now) {
        Integer n = jdbc.queryForObject(
                "SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND completed = 0 AND due_at <= ?",
                Integer.class, uid, now
        );
        return n == null ? 0 : n;
    }

    public List<Map<String, Object>> findRetranslations(String uid, boolean includeUpcoming, String now) {
        return includeUpcoming
                ? jdbc.queryForList("SELECT * FROM retranslation_queue WHERE user_id = ? AND completed = 0 ORDER BY due_at ASC LIMIT 20", uid)
                : jdbc.queryForList("SELECT * FROM retranslation_queue WHERE user_id = ? AND completed = 0 AND due_at <= ? ORDER BY due_at ASC LIMIT 20", uid, now);
    }

    public List<Map<String, Object>> findRetranslationById(int itemId, String uid) {
        return jdbc.queryForList("SELECT * FROM retranslation_queue WHERE id = ? AND user_id = ?", itemId, uid);
    }

    public void updateRetranslation(int itemId, String uid, int newStage, String nextDue, int lastScore, String lastAttemptText, boolean completed, String now) {
        jdbc.update(
                "UPDATE retranslation_queue SET stage = ?, due_at = ?, last_score = ?, last_attempt_text = ?, completed = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                newStage, nextDue, lastScore, lastAttemptText, completed ? 1 : 0, now, itemId, uid
        );
    }

    private int count(String sql, String uid) {
        Integer n = jdbc.queryForObject(sql, Integer.class, uid);
        return n == null ? 0 : n;
    }
}
