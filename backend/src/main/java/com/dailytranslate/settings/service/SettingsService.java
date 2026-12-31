package com.dailytranslate.settings.service;

import java.util.Map;

public interface SettingsService {
    Map<String, String> getSettings(String userId);
    Map<String, String> getPublicSettings(String userId);
    void saveSettings(String userId, Map<String, String> updates);
    boolean hasPersonalSupabase(String userId);
    String[] getSupabaseAuthConfig();
    Map<String, Object> getSupabaseStatus(String userId);
}
