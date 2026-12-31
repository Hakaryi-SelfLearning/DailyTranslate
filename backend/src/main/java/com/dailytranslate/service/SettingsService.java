package com.dailytranslate.service;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class SettingsService {
    private final JdbcTemplate jdbc;

    public SettingsService(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public Map<String, String> getSettings(String userId) {
        Map<String, String> cfg = new HashMap<>();
        jdbc.query("SELECT key, value FROM settings", rs -> {
            cfg.put(rs.getString("key"), rs.getString("value"));
        });

        String envGemini = System.getenv("GEMINI_API_KEY");
        String envSupaUrl = System.getenv("SUPABASE_URL");
        String envSupaKey = System.getenv("SUPABASE_KEY");
        if (envGemini != null && !envGemini.isBlank()) cfg.put("api_key", envGemini.trim());
        if (envSupaUrl != null && !envSupaUrl.isBlank()) cfg.put("supabase_url", envSupaUrl.trim());
        if (envSupaKey != null && !envSupaKey.isBlank()) cfg.put("supabase_key", envSupaKey.trim());

        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        jdbc.query("SELECT key, value FROM user_settings WHERE user_id = ?", rs -> {
            String key = rs.getString("key");
            String val = rs.getString("value");
            if (("api_key".equals(key) || "supabase_key".equals(key))) {
                if (val != null && !val.isBlank()) cfg.put(key, val);
            } else {
                cfg.put(key, val == null ? "" : val);
            }
        }, scope);
        return cfg;
    }

    public Map<String, String> getPublicSettings(String userId) {
        Map<String, String> cfg = new HashMap<>();
        jdbc.query("SELECT key, value FROM settings", rs -> {
            cfg.put(rs.getString("key"), rs.getString("value"));
        });
        cfg.put("api_key", "");
        cfg.put("supabase_key", "");

        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        jdbc.query("SELECT key, value FROM user_settings WHERE user_id = ?", rs -> {
            cfg.put(rs.getString("key"), rs.getString("value") == null ? "" : rs.getString("value"));
        }, scope);
        return cfg;
    }

    public void saveSettings(String userId, Map<String, String> updates) {
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        List<String> allowedKeys = List.of(
                "provider", "step1_model", "step2_model", "api_key",
                "anki_url", "anki_deck", "supabase_url", "supabase_key"
        );
        for (String key : allowedKeys) {
            if (updates.containsKey(key)) {
                String val = updates.get(key) == null ? "" : updates.get(key).trim();
                jdbc.update(
                        "INSERT INTO user_settings (user_id, key, value) VALUES (?, ?, ?) " +
                        "ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value",
                        scope, key, val
                );
            }
        }
    }

    public boolean hasPersonalSupabase(String userId) {
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        Map<String, String> kv = new HashMap<>();
        jdbc.query(
                "SELECT key, value FROM user_settings WHERE user_id = ? AND key IN ('supabase_url', 'supabase_key')",
                rs -> {
                    kv.put(rs.getString("key"), rs.getString("value") == null ? "" : rs.getString("value").trim());
                },
                scope
        );
        return !kv.getOrDefault("supabase_url", "").isEmpty()
                && !kv.getOrDefault("supabase_key", "").isEmpty();
    }

    public String[] getSupabaseAuthConfig() {
        String envUrl = System.getenv("SUPABASE_URL");
        String envKey = System.getenv("SUPABASE_KEY");
        if (envUrl != null && !envUrl.isBlank() && envKey != null && !envKey.isBlank()) {
            return new String[]{envUrl.trim().replaceAll("/+$", ""), envKey.trim()};
        }
        Map<String, String> s = new HashMap<>();
        jdbc.query("SELECT key, value FROM settings WHERE key IN ('supabase_url', 'supabase_key')", rs -> {
            s.put(rs.getString("key"), rs.getString("value") == null ? "" : rs.getString("value").trim());
        });
        return new String[]{
                s.getOrDefault("supabase_url", "").replaceAll("/+$", ""),
                s.getOrDefault("supabase_key", "")
        };
    }
}
