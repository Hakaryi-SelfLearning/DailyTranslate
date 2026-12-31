package com.dailytranslate.health.controller;

import com.dailytranslate.health.service.PublicLessonService;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
public class HealthController {
    private final PublicLessonService publicLessonService;

    public HealthController(PublicLessonService publicLessonService) {
        this.publicLessonService = publicLessonService;
    }

    @GetMapping("/api/health")
    public Map<String, String> health() {
        return Map.of("status", "ok", "runtime", "java-spring-boot", "database", "postgresql-jpa");
    }

    @GetMapping("/api/public/lessons")
    public List<Map<String, Object>> publicLessons() {
        return publicLessonService.listPublicLessons();
    }

    @GetMapping("/api/public/lessons/{slugOrId}")
    public Map<String, Object> publicLessonDetail(@PathVariable String slugOrId) {
        return publicLessonService.getPublicLessonDetail(slugOrId);
    }

    @GetMapping(value = "/api/sitemap.xml", produces = MediaType.APPLICATION_XML_VALUE)
    public ResponseEntity<String> sitemap() {
        return ResponseEntity.ok(publicLessonService.buildSitemapXml());
    }
}
