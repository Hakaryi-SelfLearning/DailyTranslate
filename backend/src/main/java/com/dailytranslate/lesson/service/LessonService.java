package com.dailytranslate.lesson.service;

import java.util.List;
import java.util.Map;

public interface LessonService {
    List<Map<String, Object>> listLessons(String uid);
    Map<String, Object> getLesson(String uid, int lessonId);
    void deleteLesson(String uid, int lessonId);
    Map<String, Object> generateCover(int lessonId);
    List<Map<String, Object>> listRssSources(String uid);
    Map<String, Object> createRssSource(String uid, Map<String, Object> body);
    Map<String, Object> toggleRssSource(String uid, int id, Map<String, Object> body);
    void deleteRssSource(String uid, int id);
    Map<String, Object> ingestText(String uid, Map<String, Object> body);
    Map<String, Object> ingestRss(String uid, Map<String, Object> body);
    Map<String, Object> autoIngestRss(String uid, Map<String, Object> body);
    Map<String, Object> regenerateScaffold(String uid, int lessonId) throws Exception;
    Map<String, Object> diagnoseRound1(String uid, int lessonId, Map<String, Object> body) throws Exception;
    Map<String, Object> reviseRound2(String uid, int lessonId, Map<String, Object> body) throws Exception;
    List<Map<String, Object>> listReflections(String uid, int lessonId);
    Map<String, Object> createReflection(String uid, int lessonId, Map<String, Object> body) throws Exception;
}
