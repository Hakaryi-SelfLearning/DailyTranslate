package com.dailytranslate.analytics.controller;

import com.dailytranslate.analytics.service.AnalyticsService;
import com.dailytranslate.common.security.RequestContext;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
public class AnalyticsController {
    private final AnalyticsService analyticsService;

    public AnalyticsController(AnalyticsService analyticsService) {
        this.analyticsService = analyticsService;
    }

    @GetMapping("/api/streak")
    public Map<String, Object> getStreak() {
        return analyticsService.getStreak(RequestContext.getUserId());
    }

    @PostMapping("/api/streak/checkin")
    public Map<String, Object> checkin(@RequestBody(required = false) Map<String, String> body) {
        return analyticsService.checkin(RequestContext.getUserId(), body);
    }

    @GetMapping("/api/analytics")
    public Map<String, Object> getAnalytics() {
        return analyticsService.getAnalytics(RequestContext.getUserId());
    }

    @PostMapping("/api/analytics/error-patterns")
    public Map<String, Object> analyzeErrorPatterns() throws Exception {
        return analyticsService.analyzeErrorPatterns(RequestContext.getUserId());
    }

    @PostMapping("/api/drills/generate")
    public Map<String, Object> generateDrill(@RequestBody(required = false) Map<String, Object> body) {
        return analyticsService.generateDrill(RequestContext.getUserId(), body);
    }

    @PostMapping("/api/drills/grade")
    public Map<String, Object> gradeDrill(@RequestBody Map<String, Object> body) {
        return analyticsService.gradeDrill(RequestContext.getUserId(), body);
    }

    @GetMapping("/api/retranslation/due")
    public Map<String, Object> getDueRetranslations(@RequestParam(defaultValue = "false") boolean includeUpcoming) {
        return analyticsService.getDueRetranslations(RequestContext.getUserId(), includeUpcoming);
    }

    @PostMapping("/api/retranslation/{itemId}/submit")
    public Map<String, Object> submitRetranslation(@PathVariable int itemId, @RequestBody Map<String, String> body) {
        return analyticsService.submitRetranslation(RequestContext.getUserId(), itemId, body);
    }

    @GetMapping("/api/profile")
    public Map<String, Object> getProfile() {
        return analyticsService.getProfile(RequestContext.getUserId(), RequestContext.getUserInfo());
    }

    @PutMapping("/api/profile")
    public Map<String, Object> updateProfile(@RequestBody Map<String, Object> body) {
        return analyticsService.updateProfile(RequestContext.getUserId(), RequestContext.getUserInfo(), body);
    }
}
