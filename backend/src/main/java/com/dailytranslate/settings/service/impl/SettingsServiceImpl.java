package com.dailytranslate.settings.service.impl;

import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.repository.SettingsRepository;
import com.dailytranslate.settings.service.SettingsService;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;

@Service
public class SettingsServiceImpl implements SettingsService {
    private static final List<String> ALLOWED_KEYS = List.of(
            "provider", "step1_model", "step2_model", "api_key",
            "anki_url", "anki_deck", "supabase_url", "supabase_key"
    );

    private final SettingsRepository settingsRepository;
    private final SupabaseClient supabaseClient;

    public SettingsServiceImpl(SettingsRepository settingsRepository, SupabaseClient supabaseClient) {
        this.settingsRepository = settingsRepository;
        this.supabaseClient = supabaseClient;
    }

    @Override
    public Map<String, String> getSettings(String userId) {
        Map<String, String> cfg = settingsRepository.findGlobalSettings();

        String envGemini = System.getenv("GEMINI_API_KEY");
        String envSupaUrl = System.getenv("SUPABASE_URL");
        String envSupaKey = System.getenv("SUPABASE_KEY");
        if (envGemini != null && !envGemini.isBlank()) cfg.put("api_key", envGemini.trim());
        if (envSupaUrl != null && !envSupaUrl.isBlank()) cfg.put("supabase_url", envSupaUrl.trim());
        if (envSupaKey != null && !envSupaKey.isBlank()) cfg.put("supabase_key", envSupaKey.trim());

        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        Map<String, String> userCfg = settingsRepository.findUserSettings(scope);
        for (Map.Entry<String, String> entry : userCfg.entrySet()) {
            String key = entry.getKey();
            String val = entry.getValue();
            if ("api_key".equals(key) || "supabase_key".equals(key)) {
                if (val != null && !val.isBlank()) cfg.put(key, val);
            } else {
                cfg.put(key, val == null ? "" : val);
            }
        }
        return cfg;
    }

    @Override
    public Map<String, String> getPublicSettings(String userId) {
        Map<String, String> cfg = settingsRepository.findGlobalSettings();
        cfg.put("api_key", "");
        cfg.put("supabase_key", "");

        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        cfg.putAll(settingsRepository.findUserSettings(scope));
        return cfg;
    }

    @Override
    public void saveSettings(String userId, Map<String, String> updates) {
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        for (String key : ALLOWED_KEYS) {
            if (updates.containsKey(key)) {
                String val = updates.get(key) == null ? "" : updates.get(key).trim();
                settingsRepository.upsertUserSetting(scope, key, val);
            }
        }
    }

    @Override
    public boolean hasPersonalSupabase(String userId) {
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        Map<String, String> kv = settingsRepository.findUserSupabaseSettings(scope);
        return !kv.getOrDefault("supabase_url", "").isEmpty()
                && !kv.getOrDefault("supabase_key", "").isEmpty();
    }

    @Override
    public String[] getSupabaseAuthConfig() {
        String envUrl = System.getenv("SUPABASE_URL");
        String envKey = System.getenv("SUPABASE_KEY");
        if (envUrl != null && !envUrl.isBlank() && envKey != null && !envKey.isBlank()) {
            return new String[]{envUrl.trim().replaceAll("/+$", ""), envKey.trim()};
        }
        Map<String, String> s = settingsRepository.findGlobalSupabaseSettings();
        return new String[]{
                s.getOrDefault("supabase_url", "").replaceAll("/+$", ""),
                s.getOrDefault("supabase_key", "")
        };
    }

    @Override
    public Map<String, Object> getSupabaseStatus(String userId) {
        Map<String, String> cfg = getSettings(userId);
        return supabaseClient.testConnection(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", "")
        );
    }
}
