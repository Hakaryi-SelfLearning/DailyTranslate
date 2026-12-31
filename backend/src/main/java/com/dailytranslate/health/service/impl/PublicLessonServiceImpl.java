package com.dailytranslate.health.service.impl;

import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.health.service.PublicLessonService;
import com.dailytranslate.lesson.entity.Article;
import com.dailytranslate.lesson.entity.Lesson;
import com.dailytranslate.lesson.repository.LessonRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class PublicLessonServiceImpl implements PublicLessonService {
    private final LessonRepository lessonRepository;
    private final ObjectMapper mapper;
    private final String publicSiteUrl;

    public PublicLessonServiceImpl(
            LessonRepository lessonRepository,
            ObjectMapper mapper,
            @Value("${dailytranslate.public-site-url:https://dailytranslate.haxuankhang194.workers.dev}") String publicSiteUrl
    ) {
        this.lessonRepository = lessonRepository;
        this.mapper = mapper;
        this.publicSiteUrl = publicSiteUrl.replaceAll("/+$", "");
    }

    @Override
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listPublicLessons() {
        List<Lesson> rows = lessonRepository.findPublicLessons(PageRequest.of(0, 24));
        List<Map<String, Object>> out = new ArrayList<>();
        for (Lesson l : rows) {
            Article a = l.getArticle();
            String raw = a.getRawText() == null ? "" : a.getRawText();
            out.add(Map.of(
                    "id", l.getId(),
                    "slug", slugify(a.getTitle()) + "-" + l.getId(),
                    "title", a.getTitle(),
                    "source_name", a.getSourceName(),
                    "topic_domain", l.getTopicDomain(),
                    "topic_register", l.getTopicRegister(),
                    "word_count", a.getWordCount(),
                    "excerpt", raw.length() > 160 ? raw.substring(0, 160) + "..." : raw,
                    "created_at", l.getCreatedAt()
            ));
        }
        return out;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, Object> getPublicLessonDetail(String slugOrId) {
        Integer id = extractId(slugOrId);
        if (id == null) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        Lesson l = lessonRepository.findPublicLessonById(id)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
        Article a = l.getArticle();
        String raw = a.getRawText() == null ? "" : a.getRawText();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", l.getId());
        out.put("slug", slugify(a.getTitle()) + "-" + l.getId());
        out.put("title", a.getTitle());
        out.put("source_name", a.getSourceName());
        out.put("source_url", a.getSourceUrl());
        out.put("author", a.getAuthor());
        out.put("raw_text", raw);
        out.put("word_count", a.getWordCount());
        out.put("topic_domain", l.getTopicDomain());
        out.put("topic_register", l.getTopicRegister());
        out.put("excerpt", raw.length() > 160 ? raw.substring(0, 160) + "..." : raw);
        out.put("vocab_hints", readJsonList(l.getVocabHintsJson()));
        out.put("grammar_hints", readJsonList(l.getGrammarHintsJson()));
        out.put("created_at", l.getCreatedAt());
        return out;
    }

    @Override
    public String buildSitemapXml() {
        List<String> paths = List.of(
                "/", "/luyen-dich", "/luyen-noi", "/nghe-chep", "/cloze-sprint",
                "/shadowing", "/dich-nhanh", "/kho-bai-hoc", "/the-nho", "/thong-ke", "/ho-so"
        );
        StringBuilder sb = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
        for (String p : paths) {
            sb.append("  <url><loc>").append(publicSiteUrl).append(p).append("</loc></url>\n");
        }
        sb.append("</urlset>");
        return sb.toString();
    }

    private String slugify(String text) {
        String s = Normalizer.normalize(text.toLowerCase(Locale.ROOT).replace("đ", "d"), Normalizer.Form.NFD);
        return s.replaceAll("\\p{M}", "").replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
    }

    private Integer extractId(String slugOrId) {
        if (slugOrId.matches("^\\d+$")) return Integer.parseInt(slugOrId);
        int idx = slugOrId.lastIndexOf('-');
        if (idx >= 0 && idx + 1 < slugOrId.length()) {
            String tail = slugOrId.substring(idx + 1);
            if (tail.matches("^\\d+$")) return Integer.parseInt(tail);
        }
        return null;
    }

    private List<?> readJsonList(String json) {
        try {
            return mapper.readValue(json == null || json.isBlank() ? "[]" : json, List.class);
        } catch (Exception ex) {
            return List.of();
        }
    }
}
