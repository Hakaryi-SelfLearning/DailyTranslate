package com.dailytranslate.health.service;

import java.util.List;
import java.util.Map;

public interface PublicLessonService {
    List<Map<String, Object>> listPublicLessons();
    Map<String, Object> getPublicLessonDetail(String slugOrId);
    String buildSitemapXml();
}
