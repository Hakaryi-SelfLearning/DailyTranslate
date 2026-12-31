package com.dailytranslate.health.service.impl;

import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.health.repository.PublicLessonRepository;
import com.dailytranslate.health.service.PublicLessonService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class PublicLessonServiceImpl implements PublicLessonService {
    private final PublicLessonRepository publicLessonRepository;
    private final ObjectMapper mapper;
    private final String publicSiteUrl;

    public PublicLessonServiceImpl(
            PublicLessonRepository publicLessonRepository,
            ObjectMapper mapper,
            @Value("${dailytranslate.public-site-url:https://dailytranslate.haxuankhang194.workers.dev}") String publicSiteUrl
    ) {
        this.publicLessonRepository = publicLessonRepository;
        this.mapper = mapper;
        this.publicSiteUrl = publicSiteUrl.replaceAll("/+$", "");
    }

    @Override
    public List<Map<String, Object>> listPublicLessons() {
        List<Map<String, Object>> rows = publicLessonRepository.findPublicLessons();
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            int id = ((Number) r.get("id")).intValue();
            String title = String.valueOf(r.get("title"));
            String raw = String.valueOf(r.get("raw_text"));
            out.add(Map.of(
                    "id", id,
                    "slug", slugify(title) + "-" + id,
                    "title", title,
                    "source_name", String.valueOf(r.get("source_name")),
                    "topic_domain", String.valueOf(r.get("topic_domain")),
                    "topic_register", String.valueOf(r.get("topic_register")),
                    "word_count", r.get("word_count"),
                    "excerpt", raw.length() > 160 ? raw.substring(0, 160) + "..." : raw,
                    "created_at", String.valueOf(r.get("created_at"))
            ));
        }
        return out;
    }

    @Override
    public Map<String, Object> getPublicLessonDetail(String slugOrId) {
        Integer id = extractId(slugOrId);
        if (id == null) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        List<Map<String, Object>> rows = publicLessonRepository.findPublicLessonById(id);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        Map<String, Object> r = rows.get(0);
        String title = String.valueOf(r.get("title"));
        String raw = String.valueOf(r.get("raw_text"));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("slug", slugify(title) + "-" + id);
        out.put("title", title);
        out.put("source_name", String.valueOf(r.get("source_name")));
        out.put("source_url", String.valueOf(r.get("source_url")));
        out.put("author", String.valueOf(r.get("author")));
        out.put("raw_text", raw);
        out.put("word_count", r.get("word_count"));
        out.put("topic_domain", String.valueOf(r.get("topic_domain")));
        out.put("topic_register", String.valueOf(r.get("topic_register")));
        out.put("excerpt", raw.length() > 160 ? raw.substring(0, 160) + "..." : raw);
        out.put("vocab_hints", readJsonList(String.valueOf(r.get("vocab_hints_json"))));
        out.put("grammar_hints", readJsonList(String.valueOf(r.get("grammar_hints_json"))));
        out.put("created_at", String.valueOf(r.get("created_at")));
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
