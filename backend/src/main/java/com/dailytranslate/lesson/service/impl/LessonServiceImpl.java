package com.dailytranslate.lesson.service.impl;

import com.dailytranslate.analytics.service.StudyLogService;
import com.dailytranslate.common.config.DatabaseInitializer;
import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.common.security.SsrfGuard;
import com.dailytranslate.lesson.client.RssClient;
import com.dailytranslate.lesson.repository.LessonRepository;
import com.dailytranslate.lesson.service.LessonService;
import com.dailytranslate.lesson.service.VietnameseChunkerService;
import com.dailytranslate.settings.client.LlmClient;
import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.service.CloudHydrationService;
import com.dailytranslate.settings.service.SettingsService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class LessonServiceImpl implements LessonService {
    private final LessonRepository lessonRepository;
    private final ObjectMapper mapper;
    private final DatabaseInitializer dbInit;
    private final SettingsService settingsService;
    private final LlmClient llmClient;
    private final VietnameseChunkerService chunker;
    private final RssClient rssClient;
    private final StudyLogService studyLogService;
    private final SupabaseClient supabaseClient;
    private final CloudHydrationService cloudHydrationService;

    public LessonServiceImpl(
            LessonRepository lessonRepository,
            ObjectMapper mapper,
            DatabaseInitializer dbInit,
            SettingsService settingsService,
            LlmClient llmClient,
            VietnameseChunkerService chunker,
            RssClient rssClient,
            StudyLogService studyLogService,
            SupabaseClient supabaseClient,
            CloudHydrationService cloudHydrationService
    ) {
        this.lessonRepository = lessonRepository;
        this.mapper = mapper;
        this.dbInit = dbInit;
        this.settingsService = settingsService;
        this.llmClient = llmClient;
        this.chunker = chunker;
        this.rssClient = rssClient;
        this.studyLogService = studyLogService;
        this.supabaseClient = supabaseClient;
        this.cloudHydrationService = cloudHydrationService;
    }

    @Override
    public List<Map<String, Object>> listLessons(String uid) {
        dbInit.ensureUserSeeded(uid);
        cloudHydrationService.hydrateAttempts(uid);
        return lessonRepository.findLessonsByUser(uid).stream().map(this::serializeLesson).toList();
    }

    @Override
    public Map<String, Object> getLesson(String uid, int lessonId) {
        List<Map<String, Object>> rows = lessonRepository.findLessonByIdAndUser(lessonId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        return serializeLesson(rows.get(0));
    }

    @Override
    public void deleteLesson(String uid, int lessonId) {
        List<Map<String, Object>> rows = lessonRepository.findArticleIdByLessonAndUser(lessonId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        lessonRepository.deleteArticleById(rows.get(0).get("article_id"));
    }

    @Override
    public Map<String, Object> generateCover(int lessonId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cover_url", null);
        out.put("generated", false);
        return out;
    }

    @Override
    public List<Map<String, Object>> listRssSources(String uid) {
        dbInit.ensureUserSeeded(uid);
        return lessonRepository.findRssSourcesByUser(uid).stream().map(r -> {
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

    @Override
    public Map<String, Object> createRssSource(String uid, Map<String, Object> body) {
        String name = String.valueOf(body.getOrDefault("name", "")).trim();
        String url = String.valueOf(body.getOrDefault("url", "")).trim();
        SsrfGuard.validatePublicHttpUrl(url);
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập tên nguồn RSS.");
        String desc = String.valueOf(body.getOrDefault("description", "")).trim();
        String cat = String.valueOf(body.getOrDefault("category", "Đời sống")).trim();
        boolean autoFetch = Boolean.TRUE.equals(body.get("auto_fetch"));
        lessonRepository.insertRssSourceIgnore(uid, name, url, desc, cat, autoFetch, Instant.now().toString());
        Map<String, Object> r = lessonRepository.findRssSourceByUserAndUrl(uid, url);
        return Map.of(
                "id", r.get("id"), "name", r.get("name"), "url", r.get("url"),
                "description", r.get("description"), "category", r.get("category"),
                "auto_fetch", ((Number) r.get("auto_fetch")).intValue() != 0
        );
    }

    @Override
    public Map<String, Object> toggleRssSource(String uid, int id, Map<String, Object> body) {
        boolean autoFetch = Boolean.TRUE.equals(body.get("auto_fetch"));
        lessonRepository.updateRssSourceAutoFetch(id, uid, autoFetch);
        Map<String, Object> r = lessonRepository.findRssSourceByIdAndUser(id, uid);
        return Map.of(
                "id", r.get("id"), "name", r.get("name"), "url", r.get("url"),
                "description", r.get("description"), "category", r.get("category"),
                "auto_fetch", autoFetch
        );
    }

    @Override
    public void deleteRssSource(String uid, int id) {
        lessonRepository.deleteRssSource(id, uid);
    }

    @Override
    public Map<String, Object> ingestText(String uid, Map<String, Object> body) {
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

    @Override
    public Map<String, Object> ingestRss(String uid, Map<String, Object> body) {
        String feedUrl = String.valueOf(body.getOrDefault("feed_url", "")).trim();
        String sourceName = String.valueOf(body.getOrDefault("source_name", "RSS")).trim();
        int limit = Math.max(1, Math.min(5, body.get("limit") instanceof Number n ? n.intValue() : 1));
        Set<String> existing = new HashSet<>(lessonRepository.findExistingArticleSourceUrls(uid));
        List<Map<String, Object>> arts = rssClient.fetchRssArticles(feedUrl, sourceName, limit, existing);
        if (arts.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không có bài mới nào từ nguồn RSS này.");
        List<Integer> ids = saveArticlesAsLessons(arts, true, uid);
        return Map.of("created_count", ids.size(), "lesson_ids", ids);
    }

    @Override
    public Map<String, Object> autoIngestRss(String uid, Map<String, Object> body) {
        int limit = (body != null && body.get("limit") instanceof Number n) ? Math.max(1, Math.min(5, n.intValue())) : 3;
        List<Map<String, Object>> enabled = lessonRepository.findAutoFetchRssSourcesByUser(uid);
        if (enabled.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Chưa có nguồn RSS nào được bật 'Nạp tự động'.");
        Set<String> existing = new HashSet<>(lessonRepository.findExistingArticleSourceUrls(uid));
        List<Map<String, Object>> collected = new ArrayList<>();
        int checked = 0;
        for (Map<String, Object> src : enabled) {
            if (collected.size() >= limit) break;
            checked++;
            try {
                List<Map<String, Object>> got = rssClient.fetchRssArticles(String.valueOf(src.get("url")), String.valueOf(src.get("name")), 1, existing);
                collected.addAll(got);
                for (Map<String, Object> a : got) existing.add(String.valueOf(a.get("source_url")));
            } catch (Exception ignored) {}
        }
        List<Integer> ids = collected.isEmpty() ? List.of() : saveArticlesAsLessons(collected, true, uid);
        return Map.of("created_count", ids.size(), "lesson_ids", ids, "sources_checked", checked);
    }

    @Override
    public Map<String, Object> regenerateScaffold(String uid, int lessonId) throws Exception {
        List<Map<String, Object>> rows = lessonRepository.findLessonForScaffold(lessonId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<String> known = lessonRepository.findKnownVocabTerms(uid);
        Map<String, Object> scaffold = llmClient.generateScaffolding(String.valueOf(rows.get(0).get("raw_text")), cfg, known);
        @SuppressWarnings("unchecked")
        Map<String, Object> topic = (Map<String, Object>) scaffold.getOrDefault("topic_and_tone", Map.of());
        lessonRepository.updateLessonScaffold(
                lessonId,
                String.valueOf(topic.getOrDefault("domain", "")),
                String.valueOf(topic.getOrDefault("register", "casual")),
                mapper.writeValueAsString(scaffold.getOrDefault("vocab_hints", List.of())),
                mapper.writeValueAsString(scaffold.getOrDefault("grammar_hints", List.of()))
        );
        return scaffold;
    }

    @Override
    public Map<String, Object> diagnoseRound1(String uid, int lessonId, Map<String, Object> body) throws Exception {
        String draft = String.valueOf(body.getOrDefault("user_translation", "")).trim();
        if (draft.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản dịch nháp trước khi chấm.");
        if (draft.length() > 6000) throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Bản dịch quá dài.");
        List<Map<String, Object>> rows = lessonRepository.findLessonForAttempt(lessonId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
        Map<String, Object> row = rows.get(0);
        String targetSent = body.get("target_sentence") == null ? "" : String.valueOf(body.get("target_sentence")).trim();
        String src = targetSent.isEmpty() ? String.valueOf(row.get("raw_text")) : targetSent;
        List<Map<String, Object>> hints = readListOfMaps(String.valueOf(row.get("vocab_hints_json")));
        Map<String, String> cfg = settingsService.getSettings(uid);
        Map<String, Object> res = llmClient.diagnoseRound1(src, draft, hints, cfg);

        String now = Instant.now().toString();
        String mqmJson = mapper.writeValueAsString(res.getOrDefault("errors", List.of()));
        String scoreJson = mapper.writeValueAsString(Map.of("encouragement", String.valueOf(res.getOrDefault("encouragement", ""))));
        lessonRepository.insertRound1Attempt(lessonId, draft, mqmJson, scoreJson, targetSent, now);
        lessonRepository.updateLessonStatus(lessonId, "drafting");
        studyLogService.recordStudyDay(uid, null);
        supabaseClient.upsertAttempt(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, String.valueOf(row.get("title")), 1, draft, mqmJson, scoreJson, "", "", targetSent, now);
        return res;
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, Object> reviseRound2(String uid, int lessonId, Map<String, Object> body) throws Exception {
        String rev = String.valueOf(body.getOrDefault("user_translation", "")).trim();
        if (rev.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản tự sửa trước khi nộp Lượt 2.");
        List<Map<String, Object>> rows = lessonRepository.findLessonForAttempt(lessonId, uid);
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

        Map<String, Object> res = new LinkedHashMap<>(llmClient.evaluateRound2(src, rev, hints, cfg));
        Instant nowDt = Instant.now();
        String now = nowDt.toString();
        String mqmJson = mapper.writeValueAsString(res.getOrDefault("remaining_errors", List.of()));
        String scoreJson = mapper.writeValueAsString(res.getOrDefault("score", Map.of()));
        String polish = String.valueOf(res.getOrDefault("native_polish", ""));
        String ref = String.valueOf(res.getOrDefault("reference_translation", ""));

        int attemptId = lessonRepository.insertRound2Attempt(lessonId, rev, mqmJson, scoreJson, polish, ref, targetSent, independence, revealed, now);

        List<Map<String, Object>> savedCards = new ArrayList<>();
        List<Map<String, Object>> ankiCards = (List<Map<String, Object>>) res.getOrDefault("anki_cards", List.of());
        for (Map<String, Object> c : ankiCards) {
            String fv = String.valueOf(c.getOrDefault("front_vi", ""));
            String be = String.valueOf(c.getOrDefault("back_en", ""));
            String pos = String.valueOf(c.getOrDefault("pos", ""));
            String note = String.valueOf(c.getOrDefault("note", ""));
            int cid = lessonRepository.insertFlashcard(uid, lessonId, fv, be, pos, note, now);
            savedCards.add(Map.of("id", cid, "lesson_id", lessonId, "front_vi", fv, "back_en", be, "pos", pos, "note", note, "anki_synced", false));
            supabaseClient.upsertFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, String.valueOf(row.get("title")), fv, be, pos, note, false, now);
        }

        boolean enqueued = false;
        List<Map<String, Object>> remErrors = (List<Map<String, Object>>) res.getOrDefault("remaining_errors", List.of());
        boolean hasMajor = remErrors.stream().anyMatch(e -> "major".equalsIgnoreCase(String.valueOf(e.get("severity"))));
        if (hasMajor && !src.isBlank()) {
            String sourceVi = src.length() > 400 ? src.substring(0, 400) : src;
            lessonRepository.upsertRetranslationItem(
                    uid, lessonId, String.valueOf(row.get("title")), sourceVi,
                    rev, polish, mqmJson, nowDt.plus(3, ChronoUnit.DAYS).toString(), now
            );
            enqueued = true;
        }

        lessonRepository.updateLessonStatus(lessonId, "completed");
        studyLogService.recordStudyDay(uid, null);
        supabaseClient.upsertAttempt(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, String.valueOf(row.get("title")), 2, rev, mqmJson, scoreJson, polish, ref, targetSent, now);

        res.put("saved_cards", savedCards);
        res.put("attempt_id", attemptId);
        res.put("independence_score", independence);
        res.put("revealed_hints_count", revealed);
        res.put("enqueued_retranslation", enqueued);
        return res;
    }

    @Override
    public List<Map<String, Object>> listReflections(String uid, int lessonId) {
        return lessonRepository.findReflectionsByLesson(lessonId, uid)
                .stream().map(r -> Map.<String, Object>of(
                        "id", r.get("id"),
                        "lesson_id", r.get("lesson_id"),
                        "attempt_id", r.get("attempt_id") == null ? 0 : r.get("attempt_id"),
                        "selected_errors", readStringList(String.valueOf(r.get("selected_errors_json"))),
                        "note", String.valueOf(r.get("note")),
                        "created_at", String.valueOf(r.get("created_at"))
                )).toList();
    }

    @Override
    public Map<String, Object> createReflection(String uid, int lessonId, Map<String, Object> body) throws Exception {
        List<String> selected = body.get("selected_errors") instanceof List<?> l ? l.stream().map(String::valueOf).limit(5).toList() : List.of();
        String note = String.valueOf(body.getOrDefault("note", "")).trim();
        if (selected.isEmpty() && note.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy chọn lỗi hoặc ghi 1 câu rút kinh nghiệm.");
        Integer attemptId = body.get("attempt_id") instanceof Number n ? n.intValue() : null;
        String now = Instant.now().toString();
        int id = lessonRepository.insertReflection(uid, lessonId, attemptId, mapper.writeValueAsString(selected), note, now);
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
        List<String> known = lessonRepository.findKnownVocabTerms(uid);
        String now = Instant.now().toString();
        List<Integer> ids = new ArrayList<>();
        for (Map<String, Object> art : articles) {
            int articleId = lessonRepository.insertArticle(
                    uid, art.get("title"), art.get("source_name"), art.get("source_url"),
                    art.get("author"), art.get("raw_text"), art.get("word_count"), now
            );
            Map<String, Object> sc = autoScaffold ? llmClient.generateScaffolding(String.valueOf(art.get("raw_text")), cfg, known) : Map.of();
            @SuppressWarnings("unchecked")
            Map<String, Object> topic = (Map<String, Object>) sc.getOrDefault("topic_and_tone", Map.of());
            try {
                ids.add(lessonRepository.insertLesson(
                        articleId,
                        String.valueOf(topic.getOrDefault("domain", "")),
                        String.valueOf(topic.getOrDefault("register", "casual")),
                        mapper.writeValueAsString(sc.getOrDefault("vocab_hints", List.of())),
                        mapper.writeValueAsString(sc.getOrDefault("grammar_hints", List.of())),
                        now
                ));
            } catch (Exception ignored) {}
        }
        return ids;
    }

    private Map<String, Object> serializeLesson(Map<String, Object> row) {
        int lid = ((Number) row.get("id")).intValue();
        List<Map<String, Object>> attempts = lessonRepository.findAttemptsByLesson(lid)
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
        try { return mapper.readValue(json == null || json.isBlank() ? "[]" : json, new TypeReference<>() {}); }
        catch (Exception ex) { return List.of(); }
    }

    private List<String> readStringList(String json) {
        try { return mapper.readValue(json == null || json.isBlank() ? "[]" : json, new TypeReference<>() {}); }
        catch (Exception ex) { return List.of(); }
    }

    private Map<String, Object> readMap(String json) {
        try { return mapper.readValue(json == null || json.isBlank() ? "{}" : json, new TypeReference<>() {}); }
        catch (Exception ex) { return Map.of(); }
    }
}
