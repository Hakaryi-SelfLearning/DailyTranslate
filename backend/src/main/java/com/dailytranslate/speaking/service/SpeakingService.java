package com.dailytranslate.speaking.service;

import java.util.List;
import java.util.Map;

public interface SpeakingService {
    Map<String, Object> translate(String uid, Map<String, String> body);
    Map<String, Object> explainVocab(String uid, Map<String, Object> body);
    List<Map<String, Object>> listSessions(String uid);
    Map<String, Object> startSession(String uid, Map<String, Object> body) throws Exception;
    Map<String, Object> submitTurn(String uid, Map<String, String> body) throws Exception;
    void deleteSession(String uid, String sessionId);
}
