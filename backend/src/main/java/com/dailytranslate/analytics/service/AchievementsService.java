package com.dailytranslate.analytics.service;

import java.util.Map;

public interface AchievementsService {
    Map<String, Object> evaluateProfile(String uid, Map<String, String> userInfo);
}
