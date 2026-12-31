package com.dailytranslate.speaking.controller;

import com.dailytranslate.common.security.RequestContext;
import com.dailytranslate.speaking.service.SpeakingService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class SpeakingController {
    private final SpeakingService speakingService;

    public SpeakingController(SpeakingService speakingService) {
        this.speakingService = speakingService;
    }

    @PostMapping("/api/translate")
    public Map<String, Object> translate(@RequestBody Map<String, String> body) {
        return speakingService.translate(RequestContext.getUserId(), body);
    }

    @PostMapping("/api/vocab/explain")
    public Map<String, Object> explainVocab(@RequestBody Map<String, Object> body) {
        return speakingService.explainVocab(RequestContext.getUserId(), body);
    }

    @GetMapping("/api/speaking/sessions")
    public List<Map<String, Object>> listSpeakingSessions() {
        return speakingService.listSessions(RequestContext.getUserId());
    }

    @PostMapping("/api/speaking/start")
    public Map<String, Object> startSpeaking(@RequestBody Map<String, Object> body) throws Exception {
        return speakingService.startSession(RequestContext.getUserId(), body);
    }

    @PostMapping("/api/speaking/turn")
    public Map<String, Object> speakingTurn(@RequestBody Map<String, String> body) throws Exception {
        return speakingService.submitTurn(RequestContext.getUserId(), body);
    }

    @DeleteMapping("/api/speaking/sessions/{sessionId}")
    public Map<String, Boolean> deleteSpeaking(@PathVariable String sessionId) {
        speakingService.deleteSession(RequestContext.getUserId(), sessionId);
        return Map.of("deleted", true);
    }
}
