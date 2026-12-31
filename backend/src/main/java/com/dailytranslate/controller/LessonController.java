package com.dailytranslate.controller;

import com.dailytranslate.config.ApiException;
import com.dailytranslate.config.DatabaseInitializer;
import com.dailytranslate.config.DbHelper;
import com.dailytranslate.security.RequestContext;
import com.dailytranslate.security.SsrfGuard;
import com.dailytranslate.service.*;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@RestController
public class LessonController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final DatabaseInitializer dbInit;
    private final SettingsService settingsService;
    private final LlmService llmService;
    private final VietnameseChunkerService chunker;
    private final RssService rssService;
    private final StudyLogService studyLogService;
    private final SupabaseService supabaseService;

    public LessonController(
            JdbcTemplate jdbc, ObjectMapper mapper, DatabaseInitializer dbInit,
            SettingsService settingsService, LlmService llmService,
            VietnameseChunkerService chunker, RssService rssService,
            StudyLogService studyLogService, SupabaseService supabaseService
    ) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.dbInit = dbInit;
        this.settingsService = settingsService;
        this.llmService = llmService;
        this.chunker = chunker;
        this.rssService = rssService;
        this.studyLogService = studyLogService;
        this.supabaseService = supabaseService;
    }

    @GetMapping("/api/lessons")
    public List<Map<String, Object>> listLessons() {
        String uid = RequestContext.getUserId();
        dbInit.ensureUserSeeded(uid);
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count, a.cover_key
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE a.source_name != 'Dịch Nhanh' AND a.user_id = ?
                ORDER BY l.id DESC
                """, uid
        );
        return rows.stream().map(this::serializeLesson).toList();
    }

    @GetMapping("/api/lessons/{lessonId}")
    public Map<String, Object> getLesson(@PathVariable int lessonId) {
        String uid = RequestContext.getUserId();
        List<Map<String, Object>> rows = jdbc.queryForList(
                """
                SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count, a.cover_key
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE l.id = ? AND a.user_id = ?
                """, lessonId, uid
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        return serializeLesson(rows.get(0));
    }

    @DeleteMapping("/api/lessons/{lessonId}")
    public Map<String, Boolean> deleteLesson(@PathVariable int lessonId) {
        String uid = RequestContext.getUserId();
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT a.id AS article_id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?",
                lessonId, uid
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        jdbc.update("DELETE FROM articles WHERE id = ?", rows.get(0).get("article_id"));
        return Map.of("deleted", true);
    }

    @PostMapping("/api/lessons/{lessonId}/cover")
    public Map<String, Object> generateCover(@PathVariable int lessonId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cover_url", null);
        out.put("generated", false);
        return out;
    }

    @GetMapping("/api/rss/sources")
    public List<Map<String, Object>> listRssSources() {
        String uid = RequestContext.getUserId();
        dbInit.ensureUserSeeded(uid);
        return jdbc.queryForList("SELECT * FROM rss_sources WHERE user_id = ? ORDER BY id ASC", uid)
                .stream().map(r -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", r.get("id"));
                    m.put("name", r.get("name"));
                    m.put("url", r.get("url"));
                    m.put("description", r.get("description"));
                    m.put("category", r.get("category"));
                    m.put("auto_fetch", ((Number) r.get("auto_fetch")).intValue() != 0);
                    return m;
                }).toList();
    }

    @PostMapping("/api/rss/sources")
    public Map<String, Object> createRssSource(@RequestBody Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        String name = String.valueOf(body.getOrDefault("name", "")).trim();
        String url = String.valueOf(body.getOrDefault("url", "")).trim();
        SsrfGuard.validatePublicHttpUrl(url);
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập tên nguồn RSS.");
        String desc = String.valueOf(body.getOrDefault("description", "")).trim();
        String cat = String.valueOf(body.getOrDefault("category", "Đời sống")).trim();
        boolean autoFetch = Boolean.TRUE.equals(body.get("auto_fetch"));
        jdbc.update(
                "INSERT OR IGNORE INTO rss_sources (user_id, name, url, description, category, auto_fetch, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                uid, name, url, desc, cat, autoFetch ? 1 : 0, Instant.now().toString()
        );
        Map<String, Object> r = jdbc.queryForMap("SELECT * FROM rss_sources WHERE user_id = ? AND url = ? LIMIT 1", uid, url);
        return Map.of("id", r.get("id"), "name", r.get("name"), "url", r.get("url"), "description", r.get("description"), "category", r.get("category"), "auto_fetch", ((Number) r.get("auto_fetch")).intValue() != 0);
    }

    @PatchMapping("/api/rss/sources/{id}")
    public Map<String, Object> toggleRssSource(@PathVariable int id, @RequestBody Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        boolean autoFetch = Boolean.TRUE.equals(body.get("auto_fetch"));
        jdbc.update("UPDATE rss_sources SET auto_fetch = ? WHERE id = ? AND user_id = ?", autoFetch ? 1 : 0, id, uid);
        Map<String, Object> r = jdbc.queryForMap("SELECT * FROM rss_sources WHERE id = ? AND user_id = ?", id, uid);
        return Map.of("id", r.get("id"), "name", r.get("name"), "url", r.get("url"), "description", r.get("description"), "category", r.get("category"), "auto_fetch", autoFetch);
    }

    @DeleteMapping("/api/rss/sources/{id}")
    public Map<String, Boolean> deleteRssSource(@PathVariable int id) {
        jdbc.update("DELETE FROM rss_sources WHERE id = ? AND user_id = ?", id, RequestContext.getUserId());
        return Map.of("deleted", true);
    }

    @PostMapping("/api/ingest/text")
    public Map<String, Object> ingestText(@RequestBody Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        String title = String.valueOf(body.getOrDefault("title", "Bài học mới")).trim();
        String rawText = String.valueOf(body.getOrDefault("raw_text", ""));
        if (rawText.length() > 30_000) throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Văn bản tối đa 30.000 ký tự.");
        List<String> paragraphs = chunker.cleanHtmlToParagraphs(rawText);
        if (paragraphs.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Văn bản quá ngắn hoặc không hợp lệ.");
        List<Map<String, Object>> chunks = chunker.chunkParagraphs(paragraphs, true);
        List<Map<String, Object>> arts = new ArrayList<>();
        for (int i = 0; i < chunks.size(); i++) {
            arts.add(Map.of(
                    "title", chunks.size() == 1 ? title : title + " (Phần " + (i + 1) + ")",
                    "source_name", String.valueOf(body.getOrDefault("source_name", "Tự nhập")),
                    "source_url", String.valueOf(body.getOrDefault("source_url", "")),
                    "author", String.valueOf(body.getOrDefault("author", "Sưu tầm cá nhân")),
                    "raw_text", chunks.get(i).get("text"),
                    "word_count", chunks.get(i).get("word_count")
            ));
        }
        List<Integer> ids = saveArticlesAsLessons(arts, true, uid);
        return Map.of("created_count", ids.size(), "lesson_ids", ids);
    }

    @PostMapping("/api/ingest/rss")
    public Map<String, Object> ingestRss(@RequestBody Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        String feedUrl = String.valueOf(body.getOrDefault("feed_url", "")).trim();
        String sourceName = String.valueOf(body.getOrDefault("source_name", "RSS")).trim();
        int limit = Math.max(1, Math.min(5, body.get("limit") instanceof Number n ? n.intValue() : 1));
        Set<String> existing = new HashSet<>(jdbc.queryForList("SELECT source_url FROM articles WHERE source_url != '' AND user_id = ?", String.class, uid));
        List<Map<String, Object>> arts = rssService.fetchRssArticles(feedUrl, sourceName, limit, existing);
        if (arts.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không có bài mới nào từ nguồn RSS này.");
        List<Integer> ids = saveArticlesAsLessons(arts, true, uid);
        return Map.of("created_count", ids.size(), "lesson_ids", ids);
    }

    @PostMapping("/api/ingest/rss/auto")
    public Map<String, Object> autoIngestRss(@RequestBody(required = false) Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        int limit = (body != null && body.get("limit") instanceof Number n) ? Math.max(1, Math.min(5, n.intValue())) : 3;
        List<Map<String, Object>> enabled = jdbc.queryForList("SELECT * FROM rss_sources WHERE auto_fetch = 1 AND user_id = ? ORDER BY id ASC", uid);
        if (enabled.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Chưa có nguồn RSS nào được bật 'Nạp tự động'.");
        Set<String> existing = new HashSet<>(jdbc.queryForList("SELECT source_url FROM articles WHERE source_url != '' AND user_id = ?", String.class, uid));
        List<Map<String, Object>> collected = new ArrayList<>();
        int checked = 0;
        for (Map<String, Object> src : enabled) {
            if (collected.size() >= limit) break;
            checked++;
            try {
                List<Map<String, Object>> got = rssService.fetchRssArticles(String.valueOf(src.get("url")), String.valueOf(src.get("name")), 1, existing);
                collected.addAll(got);
                for (Map<String, Object> a : got) existing.add(String.valueOf(a.get("source_url")));
            } catch (Exception ignored) {}
        }
        List<Integer> ids = collected.isEmpty() ? List.of() : saveArticlesAsLessons(collected, true, uid);
        return Map.of("created_count", ids.size(), "lesson_ids", ids, "sources_checked", checked);
    }

    @PostMapping("/api/lessons/{lessonId}/scaffold")
    public Map<String, Object> regenerateScaffold(@PathVariable int lessonId) throws Exception {
        String uid = RequestContext.getUserId();
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT l.id, a.raw_text FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?", lessonId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<String> known = jdbc.queryForList("SELECT term_en FROM known_vocab WHERE user_id = ? ORDER BY id DESC LIMIT 80", String.class, uid);
        Map<String, Object> scaffold = llmService.generateScaffolding(String.valueOf(rows.get(0).get("raw_text")), cfg, known);
        @SuppressWarnings("unchecked")
        Map<String, Object> topic = (Map<String, Object>) scaffold.getOrDefault("topic_and_tone", Map.of());
        jdbc.update("UPDATE lessons SET topic_domain = ?, topic_register = ?, vocab_hints_json = ?, grammar_hints_json = ? WHERE id = ?",
                String.valueOf(topic.getOrDefault("domain", "")),
                String.valueOf(topic.getOrDefault("register", "casual")),
                mapper.writeValueAsString(scaffold.getOrDefault("vocab_hints", List.of())),
                mapper.writeValueAsString(scaffold.getOrDefault("grammar_hints", List.of())),
                lessonId);
        return scaffold;
    }

    @PostMapping("/api/lessons/{lessonId}/diagnose")
    public Map<String, Object> diagnoseRound1(@PathVariable int lessonId, @RequestBody Map<String, Object> body) throws Exception {
        String uid = RequestContext.getUserId();
        String draft = String.valueOf(body.getOrDefault("user_translation", "")).trim();
        if (draft.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản dịch nháp trước khi chấm.");
        if (draft.length() > 6000) throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Bản dịch quá dài.");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT l.id, l.vocab_hints_json, a.raw_text, a.title FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?", lessonId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        Map<String, Object> row = rows.get(0);
        String targetSent = body.get("target_sentence") == null ? "" : String.valueOf(body.get("target_sentence")).trim();
        String src = targetSent.isEmpty() ? String.valueOf(row.get("raw_text")) : targetSent;
        List<Map<String, Object>> hints = readListOfMaps(String.valueOf(row.get("vocab_hints_json")));
        Map<String, String> cfg = settingsService.getSettings(uid);
        Map<String, Object> res = llmService.diagnoseRound1(src, draft, hints, cfg);

        String now = Instant.now().toString();
        String mqmJson = mapper.writeValueAsString(res.getOrDefault("errors", List.of()));
        String scoreJson = mapper.writeValueAsString(Map.of("encouragement", String.valueOf(res.getOrDefault("encouragement", ""))));
        jdbc.update("INSERT INTO attempts (lesson_id, round, user_translation, mqm_errors_json, score_summary_json, target_sentence, created_at) VALUES (?, 1, ?, ?, ?, ?, ?)",
                lessonId, draft, mqmJson, scoreJson, targetSent, now);
        jdbc.update("UPDATE lessons SET status = 'drafting' WHERE id = ?", lessonId);
        studyLogService.recordStudyDay(uid, null);
        supabaseService.upsertAttempt(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, String.valueOf(row.get("title")), 1, draft, mqmJson, scoreJson, "", "", targetSent, now);
        return res;
    }

    @PostMapping("/api/lessons/{lessonId}/revise")
    @SuppressWarnings("unchecked")
    public Map<String, Object> reviseRound2(@PathVariable int lessonId, @RequestBody Map<String, Object> body) throws Exception {
        String uid = RequestContext.getUserId();
        String rev = String.valueOf(body.getOrDefault("user_translation", "")).trim();
        if (rev.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản tự sửa trước khi nộp Lượt 2.");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT l.id, l.vocab_hints_json, a.raw_text, a.title FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?", lessonId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        Map<String, Object> row = rows.get(0);
        String targetSent = body.get("target_sentence") == null ? "" : String.valueOf(body.get("target_sentence")).trim();
        String src = targetSent.isEmpty() ? String.valueOf(row.get("raw_text")) : targetSent;
        List<Map<String, Object>> hints = readListOfMaps(String.valueOf(row.get("vocab_hints_json")));
        Map<String, String> cfg = settingsService.getSettings(uid);

        int revealed = body.get("revealed_hints_count") instanceof Number n ? Math.max(0, n.intValue()) : 0;
        int totalHints = body.get("total_hints_count") instanceof Number n ? Math.max(0, n.intValue()) : 0;
        String level = String.valueOf(body.getOrDefault("scaffolding_level", "full"));
        int independence = "hidden".equalsIgnoreCase(level) || totalHints <= 0
                ? 100
                : Math.max(20, Math.round(100f - (Math.min(revealed, totalHints) / (float) totalHints) * 70f));

        Map<String, Object> res = new LinkedHashMap<>(llmService.evaluateRound2(src, rev, hints, cfg));
        Instant nowDt = Instant.now();
        String now = nowDt.toString();
        String mqmJson = mapper.writeValueAsString(res.getOrDefault("remaining_errors", List.of()));
        String scoreJson = mapper.writeValueAsString(res.getOrDefault("score", Map.of()));
        String polish = String.valueOf(res.getOrDefault("native_polish", ""));
        String ref = String.valueOf(res.getOrDefault("reference_translation", ""));

        int attemptId = DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO attempts (lesson_id, round, user_translation, mqm_errors_json, score_summary_json, native_polish, reference_translation, target_sentence, independence_score, revealed_hints_count, created_at) VALUES (?, 2, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                lessonId, rev, mqmJson, scoreJson, polish, ref, targetSent, independence, revealed, now
        );

        List<Map<String, Object>> savedCards = new ArrayList<>();
        List<Map<String, Object>> ankiCards = (List<Map<String, Object>>) res.getOrDefault("anki_cards", List.of());
        for (Map<String, Object> c : ankiCards) {
            String fv = String.valueOf(c.getOrDefault("front_vi", ""));
            String be = String.valueOf(c.getOrDefault("back_en", ""));
            String pos = String.valueOf(c.getOrDefault("pos", ""));
            String note = String.valueOf(c.getOrDefault("note", ""));
            int cid = DbHelper.insertAndGetId(
                    jdbc,
                    "INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)",
                    uid, lessonId, fv, be, pos, note, now
            );
            savedCards.add(Map.of("id", cid, "lesson_id", lessonId, "front_vi", fv, "back_en", be, "pos", pos, "note", note, "anki_synced", false));
            supabaseService.upsertFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, String.valueOf(row.get("title")), fv, be, pos, note, false, now);
        }

        // Queue major errors for 3/7/21 day delayed re-translation
        boolean enqueued = false;
        List<Map<String, Object>> remErrors = (List<Map<String, Object>>) res.getOrDefault("remaining_errors", List.of());
        boolean hasMajor = remErrors.stream().anyMatch(e -> "major".equalsIgnoreCase(String.valueOf(e.get("severity"))));
        if (hasMajor && !src.isBlank()) {
            jdbc.update(
                    """
                    INSERT INTO retranslation_queue (user_id, lesson_id, lesson_title, source_vi, original_translation, original_native_polish, original_errors_json, stage, due_at, completed, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?)
                    ON CONFLICT(user_id, lesson_id, source_vi) DO UPDATE SET
                        original_translation = excluded.original_translation,
                        original_native_polish = excluded.original_native_polish,
                        stage = 0, due_at = excluded.due_at, completed = 0, updated_at = excluded.updated_at
                    """,
                    uid, lessonId, String.valueOf(row.get("title")), src.length() > 400 ? src.substring(0, 400) : src,
                    rev, polish, mqmJson, nowDt.plus(3, ChronoUnit.DAYS).toString(), now, now
            );
            enqueued = true;
        }

        jdbc.update("UPDATE lessons SET status = 'completed' WHERE id = ?", lessonId);
        studyLogService.recordStudyDay(uid, null);
        supabaseService.upsertAttempt(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, String.valueOf(row.get("title")), 2, rev, mqmJson, scoreJson, polish, ref, targetSent, now);

        res.put("saved_cards", savedCards);
        res.put("attempt_id", attemptId);
        res.put("independence_score", independence);
        res.put("revealed_hints_count", revealed);
        res.put("enqueued_retranslation", enqueued);
        return res;
    }

    @GetMapping("/api/lessons/{lessonId}/reflections")
    public List<Map<String, Object>> listReflections(@PathVariable int lessonId) {
        return jdbc.queryForList("SELECT * FROM lesson_reflections WHERE lesson_id = ? AND user_id = ? ORDER BY id DESC", lessonId, RequestContext.getUserId())
                .stream().map(r -> Map.<String, Object>of(
                        "id", r.get("id"),
                        "lesson_id", r.get("lesson_id"),
                        "attempt_id", r.get("attempt_id") == null ? 0 : r.get("attempt_id"),
                        "selected_errors", readStringList(String.valueOf(r.get("selected_errors_json"))),
                        "note", String.valueOf(r.get("note")),
                        "created_at", String.valueOf(r.get("created_at"))
                )).toList();
    }

    @PostMapping("/api/lessons/{lessonId}/reflections")
    @SuppressWarnings("unchecked")
    public Map<String, Object> createReflection(@PathVariable int lessonId, @RequestBody Map<String, Object> body) throws Exception {
        String uid = RequestContext.getUserId();
        List<String> selected = body.get("selected_errors") instanceof List<?> l ? l.stream().map(String::valueOf).limit(5).toList() : List.of();
        String note = String.valueOf(body.getOrDefault("note", "")).trim();
        if (selected.isEmpty() && note.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy chọn lỗi hoặc ghi 1 câu rút kinh nghiệm.");
        Integer attemptId = body.get("attempt_id") instanceof Number n ? n.intValue() : null;
        String now = Instant.now().toString();
        int id = DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO lesson_reflections (user_id, lesson_id, attempt_id, selected_errors_json, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                uid, lessonId, attemptId, mapper.writeValueAsString(selected), note, now
        );
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", id);
        out.put("lesson_id", lessonId);
        out.put("attempt_id", attemptId);
        out.put("selected_errors", selected);
        out.put("note", note);
        out.put("created_at", now);
        return out;
    }

    private List<Integer> saveArticlesAsLessons(List<Map<String, Object>> articles, boolean autoScaffold, String uid) {
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<String> known = jdbc.queryForList("SELECT term_en FROM known_vocab WHERE user_id = ? ORDER BY id DESC LIMIT 80", String.class, uid);
        String now = Instant.now().toString();
        List<Integer> ids = new ArrayList<>();
        for (Map<String, Object> art : articles) {
            int articleId = DbHelper.insertAndGetId(
                    jdbc,
                    "INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, cover_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)",
                    uid, art.get("title"), art.get("source_name"), art.get("source_url"), art.get("author"), art.get("raw_text"), art.get("word_count"), now
            );
            Map<String, Object> sc = autoScaffold ? llmService.generateScaffolding(String.valueOf(art.get("raw_text")), cfg, known) : Map.of();
            @SuppressWarnings("unchecked")
            Map<String, Object> topic = (Map<String, Object>) sc.getOrDefault("topic_and_tone", Map.of());
            try {
                ids.add(DbHelper.insertAndGetId(
                        jdbc,
                        "INSERT INTO lessons (article_id, topic_domain, topic_register, vocab_hints_json, grammar_hints_json, status, created_at) VALUES (?, ?, ?, ?, ?, 'new', ?)",
                        articleId, String.valueOf(topic.getOrDefault("domain", "")), String.valueOf(topic.getOrDefault("register", "casual")),
                        mapper.writeValueAsString(sc.getOrDefault("vocab_hints", List.of())),
                        mapper.writeValueAsString(sc.getOrDefault("grammar_hints", List.of())), now
                ));
            } catch (Exception ignored) {}
        }
        return ids;
    }

    private Map<String, Object> serializeLesson(Map<String, Object> row) {
        int lid = ((Number) row.get("id")).intValue();
        List<Map<String, Object>> attempts = jdbc.queryForList("SELECT * FROM attempts WHERE lesson_id = ? ORDER BY id ASC", lid)
                .stream().map(a -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", a.get("id"));
                    m.put("round", a.get("round"));
                    m.put("user_translation", String.valueOf(a.getOrDefault("user_translation", "")));
                    m.put("mqm_errors", readListOfMaps(String.valueOf(a.getOrDefault("mqm_errors_json", "[]"))));
                    m.put("score_summary", readMap(String.valueOf(a.getOrDefault("score_summary_json", "{}"))));
                    m.put("native_polish", String.valueOf(a.getOrDefault("native_polish", "")));
                    m.put("reference_translation", String.valueOf(a.getOrDefault("reference_translation", "")));
                    m.put("target_sentence", String.valueOf(a.getOrDefault("target_sentence", "")));
                    m.put("independence_score", a.get("independence_score") == null ? 100 : a.get("independence_score"));
                    m.put("revealed_hints_count", a.get("revealed_hints_count") == null ? 0 : a.get("revealed_hints_count"));
                    m.put("created_at", String.valueOf(a.getOrDefault("created_at", "")));
                    return m;
                }).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", lid);
        out.put("article_id", row.get("article_id"));
        out.put("title", row.get("title"));
        out.put("cover_url", null);
        out.put("source_name", row.get("source_name"));
        out.put("source_url", row.get("source_url"));
        out.put("author", row.get("author"));
        out.put("raw_text", row.get("raw_text"));
        out.put("word_count", row.get("word_count"));
        out.put("topic_domain", row.get("topic_domain"));
        out.put("topic_register", row.get("topic_register"));
        out.put("vocab_hints", readListOfMaps(String.valueOf(row.getOrDefault("vocab_hints_json", "[]"))));
        out.put("grammar_hints", readListOfMaps(String.valueOf(row.getOrDefault("grammar_hints_json", "[]"))));
        out.put("status", row.get("status"));
        out.put("created_at", row.get("created_at"));
        out.put("attempts", attempts);
        return out;
    }

    private List<Map<String, Object>> readListOfMaps(String json) {
        try {
            return mapper.readValue(json == null || json.isBlank() ? "[]" : json, new TypeReference<>() {});
        } catch (Exception ex) { return List.of(); }
    }

    private List<String> readStringList(String json) {
        try {
            return mapper.readValue(json == null || json.isBlank() ? "[]" : json, new TypeReference<>() {});
        } catch (Exception ex) { return List.of(); }
    }

    private Map<String, Object> readMap(String json) {
        try {
            return mapper.readValue(json == null || json.isBlank() ? "{}" : json, new TypeReference<>() {});
        } catch (Exception ex) { return Map.of(); }
    }
}
