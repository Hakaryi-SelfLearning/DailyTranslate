package com.dailytranslate.analytics.service;

import java.util.Map;

public interface AnalyticsService {
    Map<String, Object> getStreak(String uid);
    Map<String, Object> checkin(String uid, Map<String, String> body);
    Map<String, Object> getAnalytics(String uid);
    Map<String, Object> analyzeErrorPatterns(String uid) throws Exception;
    Map<String, Object> generateDrill(String uid, Map<String, Object> body);
    Map<String, Object> gradeDrill(String uid, Map<String, Object> body);
    Map<String, Object> getDueRetranslations(String uid, boolean includeUpcoming);
    Map<String, Object> submitRetranslation(String uid, int itemId, Map<String, String> body);
    Map<String, Object> getProfile(String uid, Map<String, String> userInfo);
    Map<String, Object> updateProfile(String uid, Map<String, String> userInfo, Map<String, Object> body);
}
