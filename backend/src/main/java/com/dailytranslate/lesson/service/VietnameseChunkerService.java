package com.dailytranslate.lesson.service;

import java.util.List;
import java.util.Map;

public interface VietnameseChunkerService {
    List<String> cleanHtmlToParagraphs(String htmlOrText);
    List<Map<String, Object>> chunkParagraphs(List<String> paragraphs, boolean allowShortFallback);
}
