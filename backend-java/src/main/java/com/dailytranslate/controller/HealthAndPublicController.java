package com.dailytranslate.controller;

import com.dailytranslate.config.ApiException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;

import java.text.Normalizer;
import java.util.*;

@RestController
public class HealthAndPublicController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final String publicSiteUrl;

    public HealthAndPublicController(
            JdbcTemplate jdbc,
            ObjectMapper mapper,
            @Value("${dailytranslate.public-site-url:https://dailytranslate.haxuankhang194.workers.dev}") String publicSiteUrl
    ) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.publicSiteUrl = publicSiteUrl.replaceAll("/+$", "");
    }

    @GetMapping("/api/health")
    public Map<String, String> health() {
        return Map.of("status", "ok", "runtime", "java-spring-boot");
    }

    @GetMapping("/api/public/lessons")
    public List<Map<String, Object>> publicLessons() {
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT l.id, l.topic_domain, l.topic_register, l.created_at,
                       a.title, a.source_name, a.raw_text, a.word_count
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE a.source_name = 'Bài học mẫu' OR a.user_id = ''
                ORDER BY l.id DESC LIMIT 24
                """
        );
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

    @GetMapping("/api/public/lessons/{slugOrId}")
    public Map<String, Object> publicLessonDetail(@PathVariable String slugOrId) {
        Integer id = extractId(slugOrId);
        if (id == null) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE l.id = ? LIMIT 1
                """, id
        );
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

    @GetMapping(value = "/api/sitemap.xml", produces = MediaType.APPLICATION_XML_VALUE)
    public ResponseEntity<String> sitemap() {
        List<String> paths = List.of("/", "/luyen-dich", "/luyen-noi", "/nghe-chep", "/cloze-sprint", "/shadowing", "/dich-nhanh", "/kho-bai-hoc", "/the-nho", "/thong-ke", "/ho-so");
        StringBuilder sb = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n");
        for (String p : paths) {
            sb.append("  <url><loc>").append(publicSiteUrl).append(p).append("</loc></url>\n");
        }
        sb.append("</urlset>");
        return ResponseEntity.ok(sb.toString());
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
