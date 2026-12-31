package com.dailytranslate.speaking.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class SpeakingRepository {
    private final JdbcTemplate jdbc;

    public SpeakingRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> findSessionsByUser(String uid) {
        return jdbc.queryForList(
                "SELECT * FROM speaking_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 30",
                uid
        );
    }

    public List<Map<String, Object>> findSessionByIdAndUser(String sessionId, String uid) {
        return jdbc.queryForList(
                "SELECT * FROM speaking_sessions WHERE id = ? AND user_id = ?",
                sessionId, uid
        );
    }

    public Map<String, Object> findSessionById(String sessionId) {
        return jdbc.queryForMap("SELECT * FROM speaking_sessions WHERE id = ?", sessionId);
    }

    public void insertSession(String sid, String uid, String topic, String level, int evalInterval, String messagesJson, String now) {
        jdbc.update(
                "INSERT INTO speaking_sessions (id, user_id, topic, level, eval_interval, turns_count, messages_json, evaluations_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, '[]', ?, ?)",
                sid, uid, topic, level, evalInterval, messagesJson, now, now
        );
    }

    public void updateSessionTurn(String sid, String uid, int turns, String messagesJson, String evaluationsJson, String now) {
        jdbc.update(
                "UPDATE speaking_sessions SET turns_count = ?, messages_json = ?, evaluations_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                turns, messagesJson, evaluationsJson, now, sid, uid
        );
    }

    public void deleteSession(String sid, String uid) {
        jdbc.update("DELETE FROM speaking_sessions WHERE id = ? AND user_id = ?", sid, uid);
    }
}
