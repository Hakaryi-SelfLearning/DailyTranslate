package com.dailytranslate.settings.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.HashMap;
import java.util.Map;

@Repository
public class SettingsRepository {
    private final JdbcTemplate jdbc;

    public SettingsRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, String> findGlobalSettings() {
        Map<String, String> cfg = new HashMap<>();
        jdbc.query("SELECT key, value FROM settings", rs -> {
            cfg.put(rs.getString("key"), rs.getString("value"));
        });
        return cfg;
    }

    public Map<String, String> findUserSettings(String scope) {
        Map<String, String> cfg = new HashMap<>();
        jdbc.query("SELECT key, value FROM user_settings WHERE user_id = ?", rs -> {
            cfg.put(rs.getString("key"), rs.getString("value") == null ? "" : rs.getString("value"));
        }, scope);
        return cfg;
    }

    public Map<String, String> findUserSupabaseSettings(String scope) {
        Map<String, String> kv = new HashMap<>();
        jdbc.query(
                "SELECT key, value FROM user_settings WHERE user_id = ? AND key IN ('supabase_url', 'supabase_key')",
                rs -> {
                    kv.put(rs.getString("key"), rs.getString("value") == null ? "" : rs.getString("value").trim());
                },
                scope
        );
        return kv;
    }

    public Map<String, String> findGlobalSupabaseSettings() {
        Map<String, String> s = new HashMap<>();
        jdbc.query("SELECT key, value FROM settings WHERE key IN ('supabase_url', 'supabase_key')", rs -> {
            s.put(rs.getString("key"), rs.getString("value") == null ? "" : rs.getString("value").trim());
        });
        return s;
    }

    public void upsertUserSetting(String scope, String key, String value) {
        jdbc.update(
                "INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?) " +
                        "ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value",
                scope, key, value
        );
    }
}
