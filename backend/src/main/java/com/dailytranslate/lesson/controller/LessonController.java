package com.dailytranslate.lesson.controller;

import com.dailytranslate.common.security.RequestContext;
import com.dailytranslate.lesson.service.LessonService;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
public class LessonController {
    private final LessonService lessonService;

    public LessonController(LessonService lessonService) {
        this.lessonService = lessonService;
    }

    @GetMapping("/api/lessons")
    public List<Map<String, Object>> listLessons() {
        return lessonService.listLessons(RequestContext.getUserId());
    }

    @GetMapping("/api/lessons/{lessonId}")
    public Map<String, Object> getLesson(@PathVariable int lessonId) {
        return lessonService.getLesson(RequestContext.getUserId(), lessonId);
    }

    @DeleteMapping("/api/lessons/{lessonId}")
    public Map<String, Boolean> deleteLesson(@PathVariable int lessonId) {
        lessonService.deleteLesson(RequestContext.getUserId(), lessonId);
        return Map.of("deleted", true);
    }

    @PostMapping("/api/lessons/{lessonId}/cover")
    public Map<String, Object> generateCover(@PathVariable int lessonId) {
        return lessonService.generateCover(lessonId);
    }

    @GetMapping("/api/rss/sources")
    public List<Map<String, Object>> listRssSources() {
        return lessonService.listRssSources(RequestContext.getUserId());
    }

    @PostMapping("/api/rss/sources")
    public Map<String, Object> createRssSource(@RequestBody Map<String, Object> body) {
        return lessonService.createRssSource(RequestContext.getUserId(), body);
    }

    @PatchMapping("/api/rss/sources/{id}")
    public Map<String, Object> toggleRssSource(@PathVariable int id, @RequestBody Map<String, Object> body) {
        return lessonService.toggleRssSource(RequestContext.getUserId(), id, body);
    }

    @DeleteMapping("/api/rss/sources/{id}")
    public Map<String, Boolean> deleteRssSource(@PathVariable int id) {
        lessonService.deleteRssSource(RequestContext.getUserId(), id);
        return Map.of("deleted", true);
    }

    @PostMapping("/api/ingest/text")
    public Map<String, Object> ingestText(@RequestBody Map<String, Object> body) {
        return lessonService.ingestText(RequestContext.getUserId(), body);
    }

    @PostMapping("/api/ingest/rss")
    public Map<String, Object> ingestRss(@RequestBody Map<String, Object> body) {
        return lessonService.ingestRss(RequestContext.getUserId(), body);
    }

    @PostMapping("/api/ingest/rss/auto")
    public Map<String, Object> autoIngestRss(@RequestBody(required = false) Map<String, Object> body) {
        return lessonService.autoIngestRss(RequestContext.getUserId(), body);
    }

    @PostMapping("/api/lessons/{lessonId}/scaffold")
    public Map<String, Object> regenerateScaffold(@PathVariable int lessonId) throws Exception {
        return lessonService.regenerateScaffold(RequestContext.getUserId(), lessonId);
    }

    @PostMapping("/api/lessons/{lessonId}/diagnose")
    public Map<String, Object> diagnoseRound1(@PathVariable int lessonId, @RequestBody Map<String, Object> body) throws Exception {
        return lessonService.diagnoseRound1(RequestContext.getUserId(), lessonId, body);
    }

    @PostMapping("/api/lessons/{lessonId}/revise")
    public Map<String, Object> reviseRound2(@PathVariable int lessonId, @RequestBody Map<String, Object> body) throws Exception {
        return lessonService.reviseRound2(RequestContext.getUserId(), lessonId, body);
    }

    @GetMapping("/api/lessons/{lessonId}/reflections")
    public List<Map<String, Object>> listReflections(@PathVariable int lessonId) {
        return lessonService.listReflections(RequestContext.getUserId(), lessonId);
    }

    @PostMapping("/api/lessons/{lessonId}/reflections")
    public Map<String, Object> createReflection(@PathVariable int lessonId, @RequestBody Map<String, Object> body) throws Exception {
        return lessonService.createReflection(RequestContext.getUserId(), lessonId, body);
    }
}
