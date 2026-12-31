package com.dailytranslate.settings.controller;

import com.dailytranslate.common.security.RequestContext;
import com.dailytranslate.settings.service.SettingsService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
public class SettingsController {
    private final SettingsService settingsService;

    public SettingsController(SettingsService settingsService) {
        this.settingsService = settingsService;
    }

    @GetMapping("/api/settings")
    public Map<String, String> getSettings() {
        return settingsService.getPublicSettings(RequestContext.getUserId());
    }

    @PostMapping("/api/settings")
    public Map<String, String> saveSettings(@RequestBody Map<String, String> body) {
        String uid = RequestContext.getUserId();
        settingsService.saveSettings(uid, body);
        return settingsService.getPublicSettings(uid);
    }

    @GetMapping("/api/supabase/status")
    public Map<String, Object> supabaseStatus() {
        return settingsService.getSupabaseStatus(RequestContext.getUserId());
    }
}
