package com.dailytranslate.settings.service.impl;

import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.entity.GlobalSetting;
import com.dailytranslate.settings.entity.UserSetting;
import com.dailytranslate.settings.repository.GlobalSettingRepository;
import com.dailytranslate.settings.repository.UserSettingRepository;
import com.dailytranslate.settings.service.SettingsService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

@Service
public class SettingsServiceImpl implements SettingsService {
    private static final List<String> ALLOWED_KEYS = List.of(
            "provider", "step1_model", "step2_model", "api_key",
            "anki_url", "anki_deck", "supabase_url", "supabase_key"
    );
    private static final List<String> SUPABASE_KEYS = List.of("supabase_url", "supabase_key");

    private final GlobalSettingRepository globalSettingRepository;
    private final UserSettingRepository userSettingRepository;
    private final SupabaseClient supabaseClient;

    public SettingsServiceImpl(
            GlobalSettingRepository globalSettingRepository,
            UserSettingRepository userSettingRepository,
            SupabaseClient supabaseClient
    ) {
        this.globalSettingRepository = globalSettingRepository;
        this.userSettingRepository = userSettingRepository;
        this.supabaseClient = supabaseClient;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, String> getSettings(String userId) {
        Map<String, String> cfg = loadGlobalMap();

        String envGemini = System.getenv("GEMINI_API_KEY");
        String envSupaUrl = System.getenv("SUPABASE_URL");
        String envSupaKey = System.getenv("SUPABASE_KEY");
        if (envGemini != null && !envGemini.isBlank()) cfg.put("api_key", envGemini.trim());
        if (envSupaUrl != null && !envSupaUrl.isBlank()) cfg.put("supabase_url", envSupaUrl.trim());
        if (envSupaKey != null && !envSupaKey.isBlank()) cfg.put("supabase_key", envSupaKey.trim());

        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        for (UserSetting s : userSettingRepository.findByUserId(scope)) {
            String key = s.getSettingKey();
            String val = s.getSettingValue() == null ? "" : s.getSettingValue();
            if ("api_key".equals(key) || "supabase_key".equals(key)) {
                if (!val.isBlank()) cfg.put(key, val);
            } else {
                cfg.put(key, val);
            }
        }
        return cfg;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, String> getPublicSettings(String userId) {
        Map<String, String> cfg = loadGlobalMap();
        cfg.put("api_key", "");
        cfg.put("supabase_key", "");

        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        for (UserSetting s : userSettingRepository.findByUserId(scope)) {
            cfg.put(s.getSettingKey(), s.getSettingValue() == null ? "" : s.getSettingValue());
        }
        return cfg;
    }

    @Override
    @Transactional
    public void saveSettings(String userId, Map<String, String> updates) {
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        for (String key : ALLOWED_KEYS) {
            if (updates.containsKey(key)) {
                String val = updates.get(key) == null ? "" : updates.get(key).trim();
                userSettingRepository.save(new UserSetting(scope, key, val));
            }
        }
    }

    @Override
    @Transactional(readOnly = true)
    public boolean hasPersonalSupabase(String userId) {
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        Map<String, String> kv = new HashMap<>();
        for (UserSetting s : userSettingRepository.findByUserIdAndSettingKeyIn(scope, SUPABASE_KEYS)) {
            kv.put(s.getSettingKey(), s.getSettingValue() == null ? "" : s.getSettingValue().trim());
        }
        return !kv.getOrDefault("supabase_url", "").isEmpty()
                && !kv.getOrDefault("supabase_key", "").isEmpty();
    }

    @Override
    @Transactional(readOnly = true)
    public String[] getSupabaseAuthConfig() {
        String envUrl = System.getenv("SUPABASE_URL");
        String envKey = System.getenv("SUPABASE_KEY");
        if (envUrl != null && !envUrl.isBlank() && envKey != null && !envKey.isBlank()) {
            return new String[]{envUrl.trim().replaceAll("/+$", ""), envKey.trim()};
        }
        Map<String, String> s = new HashMap<>();
        for (GlobalSetting gs : globalSettingRepository.findBySettingKeyIn(SUPABASE_KEYS)) {
            s.put(gs.getSettingKey(), gs.getSettingValue() == null ? "" : gs.getSettingValue().trim());
        }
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

    private Map<String, String> loadGlobalMap() {
        Map<String, String> cfg = new HashMap<>();
        for (GlobalSetting gs : globalSettingRepository.findAll()) {
            cfg.put(gs.getSettingKey(), gs.getSettingValue() == null ? "" : gs.getSettingValue());
        }
        return cfg;
    }
}
