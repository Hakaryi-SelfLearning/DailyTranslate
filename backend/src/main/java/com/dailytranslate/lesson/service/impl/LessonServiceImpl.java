package com.dailytranslate.lesson.service.impl;

import com.dailytranslate.DatabaseInitializer;
import com.dailytranslate.analytics.entity.RetranslationQueue;
import com.dailytranslate.analytics.repository.RetranslationQueueRepository;
import com.dailytranslate.analytics.service.StudyLogService;
import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.common.security.SsrfGuard;
import com.dailytranslate.flashcard.entity.Flashcard;
import com.dailytranslate.flashcard.entity.KnownVocab;
import com.dailytranslate.flashcard.repository.FlashcardRepository;
import com.dailytranslate.flashcard.repository.KnownVocabRepository;
import com.dailytranslate.lesson.client.RssClient;
import com.dailytranslate.lesson.entity.Article;
import com.dailytranslate.lesson.entity.Attempt;
import com.dailytranslate.lesson.entity.Lesson;
import com.dailytranslate.lesson.entity.LessonReflection;
import com.dailytranslate.lesson.entity.RssSource;
import com.dailytranslate.lesson.repository.ArticleRepository;
import com.dailytranslate.lesson.repository.AttemptRepository;
import com.dailytranslate.lesson.repository.LessonReflectionRepository;
import com.dailytranslate.lesson.repository.LessonRepository;
import com.dailytranslate.lesson.repository.RssSourceRepository;
import com.dailytranslate.lesson.service.LessonService;
import com.dailytranslate.lesson.service.VietnameseChunkerService;
import com.dailytranslate.settings.client.LlmClient;
import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.service.CloudHydrationService;
import com.dailytranslate.settings.service.SettingsService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class LessonServiceImpl implements LessonService {
    private final LessonRepository lessonRepository;
    private final ArticleRepository articleRepository;
    private final AttemptRepository attemptRepository;
    private final RssSourceRepository rssSourceRepository;
    private final LessonReflectionRepository reflectionRepository;
    private final FlashcardRepository flashcardRepository;
    private final KnownVocabRepository knownVocabRepository;
    private final RetranslationQueueRepository retranslationQueueRepository;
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
            ArticleRepository articleRepository,
            AttemptRepository attemptRepository,
            RssSourceRepository rssSourceRepository,
            LessonReflectionRepository reflectionRepository,
            FlashcardRepository flashcardRepository,
            KnownVocabRepository knownVocabRepository,
            RetranslationQueueRepository retranslationQueueRepository,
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
        this.articleRepository = articleRepository;
        this.attemptRepository = attemptRepository;
        this.rssSourceRepository = rssSourceRepository;
        this.reflectionRepository = reflectionRepository;
        this.flashcardRepository = flashcardRepository;
        this.knownVocabRepository = knownVocabRepository;
        this.retranslationQueueRepository = retranslationQueueRepository;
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
    @Transactional
    public List<Map<String, Object>> listLessons(String uid) {
        dbInit.ensureUserSeeded(uid);
        cloudHydrationService.hydrateAttempts(uid);
        return lessonRepository.findLibraryLessonsByUserId(uid).stream().map(this::serializeLesson).toList();
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, Object> getLesson(String uid, int lessonId) {
        Lesson lesson = lessonRepository.findByIdAndUserIdWithArticle(lessonId, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
        return serializeLesson(lesson);
    }

    @Override
    @Transactional
    public void deleteLesson(String uid, int lessonId) {
        Lesson lesson = lessonRepository.findByIdAndUserIdWithArticle(lessonId, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
        articleRepository.delete(lesson.getArticle());
    }

    @Override
    public Map<String, Object> generateCover(int lessonId) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("cover_url", null);
        out.put("generated", false);
        return out;
    }

    @Override
    @Transactional
    public List<Map<String, Object>> listRssSources(String uid) {
        dbInit.ensureUserSeeded(uid);
        return rssSourceRepository.findByUserIdOrderByIdAsc(uid).stream().map(this::serializeRss).toList();
    }

    @Override
    @Transactional
    public Map<String, Object> createRssSource(String uid, Map<String, Object> body) {
        String name = String.valueOf(body.getOrDefault("name", "")).trim();
        String url = String.valueOf(body.getOrDefault("url", "")).trim();
        SsrfGuard.validatePublicHttpUrl(url);
        if (name.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập tên nguồn RSS.");
        String desc = String.valueOf(body.getOrDefault("description", "")).trim();
        String cat = String.valueOf(body.getOrDefault("category", "Đời sống")).trim();
        boolean autoFetch = Boolean.TRUE.equals(body.get("auto_fetch"));

        RssSource src = rssSourceRepository.findByUserIdAndUrl(uid, url).orElse(null);
        if (src == null) {
            src = new RssSource();
            src.setUserId(uid);
            src.setName(name);
            src.setUrl(url);
            src.setDescription(desc);
            src.setCategory(cat);
            src.setAutoFetch(autoFetch);
            src.setCreatedAt(Instant.now().toString());
            src = rssSourceRepository.save(src);
        }
        return serializeRss(src);
    }

    @Override
    @Transactional
    public Map<String, Object> toggleRssSource(String uid, int id, Map<String, Object> body) {
        boolean autoFetch = Boolean.TRUE.equals(body.get("auto_fetch"));
        RssSource src = rssSourceRepository.findByIdAndUserId(id, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy nguồn RSS."));
        src.setAutoFetch(autoFetch);
        src = rssSourceRepository.save(src);
        return serializeRss(src);
    }

    @Override
    @Transactional
    public void deleteRssSource(String uid, int id) {
        rssSourceRepository.deleteByIdAndUserId(id, uid);
    }

    @Override
    @Transactional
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
    @Transactional
    public Map<String, Object> ingestRss(String uid, Map<String, Object> body) {
        String feedUrl = String.valueOf(body.getOrDefault("feed_url", "")).trim();
        String sourceName = String.valueOf(body.getOrDefault("source_name", "RSS")).trim();
        int limit = Math.max(1, Math.min(5, body.get("limit") instanceof Number n ? n.intValue() : 1));
        Set<String> existing = new HashSet<>(articleRepository.findNonEmptySourceUrlsByUserId(uid));
        List<Map<String, Object>> arts = rssClient.fetchRssArticles(feedUrl, sourceName, limit, existing);
        if (arts.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không có bài mới nào từ nguồn RSS này.");
        List<Integer> ids = saveArticlesAsLessons(arts, true, uid);
        return Map.of("created_count", ids.size(), "lesson_ids", ids);
    }

    @Override
    @Transactional
    public Map<String, Object> autoIngestRss(String uid, Map<String, Object> body) {
        int limit = (body != null && body.get("limit") instanceof Number n) ? Math.max(1, Math.min(5, n.intValue())) : 3;
        List<RssSource> enabled = rssSourceRepository.findByAutoFetchTrueAndUserIdOrderByIdAsc(uid);
        if (enabled.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Chưa có nguồn RSS nào được bật 'Nạp tự động'.");
        Set<String> existing = new HashSet<>(articleRepository.findNonEmptySourceUrlsByUserId(uid));
        List<Map<String, Object>> collected = new ArrayList<>();
        int checked = 0;
        for (RssSource src : enabled) {
            if (collected.size() >= limit) break;
            checked++;
            try {
                List<Map<String, Object>> got = rssClient.fetchRssArticles(src.getUrl(), src.getName(), 1, existing);
                collected.addAll(got);
                for (Map<String, Object> a : got) existing.add(String.valueOf(a.get("source_url")));
            } catch (Exception ignored) {}
        }
        List<Integer> ids = collected.isEmpty() ? List.of() : saveArticlesAsLessons(collected, true, uid);
        return Map.of("created_count", ids.size(), "lesson_ids", ids, "sources_checked", checked);
    }

    @Override
    @Transactional
    public Map<String, Object> regenerateScaffold(String uid, int lessonId) throws Exception {
        Lesson lesson = lessonRepository.findByIdAndUserIdWithArticle(lessonId, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<String> known = findKnownVocabTerms(uid);
        Map<String, Object> scaffold = llmClient.generateScaffolding(lesson.getArticle().getRawText(), cfg, known);
        @SuppressWarnings("unchecked")
        Map<String, Object> topic = (Map<String, Object>) scaffold.getOrDefault("topic_and_tone", Map.of());
        lesson.setTopicDomain(String.valueOf(topic.getOrDefault("domain", "")));
        lesson.setTopicRegister(String.valueOf(topic.getOrDefault("register", "casual")));
        lesson.setVocabHintsJson(mapper.writeValueAsString(scaffold.getOrDefault("vocab_hints", List.of())));
        lesson.setGrammarHintsJson(mapper.writeValueAsString(scaffold.getOrDefault("grammar_hints", List.of())));
        lessonRepository.save(lesson);
        return scaffold;
    }

    @Override
    @Transactional
    public Map<String, Object> diagnoseRound1(String uid, int lessonId, Map<String, Object> body) throws Exception {
        String draft = String.valueOf(body.getOrDefault("user_translation", "")).trim();
        if (draft.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản dịch nháp trước khi chấm.");
        if (draft.length() > 6000) throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Bản dịch quá dài.");
        Lesson lesson = lessonRepository.findByIdAndUserIdWithArticle(lessonId, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
        String targetSent = body.get("target_sentence") == null ? "" : String.valueOf(body.get("target_sentence")).trim();
        String src = targetSent.isEmpty() ? lesson.getArticle().getRawText() : targetSent;
        List<Map<String, Object>> hints = readListOfMaps(lesson.getVocabHintsJson());
        Map<String, String> cfg = settingsService.getSettings(uid);
        Map<String, Object> res = llmClient.diagnoseRound1(src, draft, hints, cfg);

        String now = Instant.now().toString();
        String mqmJson = mapper.writeValueAsString(res.getOrDefault("errors", List.of()));
        String scoreJson = mapper.writeValueAsString(Map.of("encouragement", String.valueOf(res.getOrDefault("encouragement", ""))));

        Attempt att = new Attempt();
        att.setLesson(lesson);
        att.setRound(1);
        att.setUserTranslation(draft);
        att.setMqmErrorsJson(mqmJson);
        att.setScoreSummaryJson(scoreJson);
        att.setTargetSentence(targetSent);
        att.setCreatedAt(now);
        attemptRepository.save(att);

        lesson.setStatus("drafting");
        lessonRepository.save(lesson);
        studyLogService.recordStudyDay(uid, null);
        supabaseClient.upsertAttempt(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, lesson.getArticle().getTitle(), 1, draft, mqmJson, scoreJson, "", "", targetSent, now);
        return res;
    }

    @Override
    @SuppressWarnings("unchecked")
    @Transactional
    public Map<String, Object> reviseRound2(String uid, int lessonId, Map<String, Object> body) throws Exception {
        String rev = String.valueOf(body.getOrDefault("user_translation", "")).trim();
        if (rev.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản tự sửa trước khi nộp Lượt 2.");
        Lesson lesson = lessonRepository.findByIdAndUserIdWithArticle(lessonId, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
        String targetSent = body.get("target_sentence") == null ? "" : String.valueOf(body.get("target_sentence")).trim();
        String src = targetSent.isEmpty() ? lesson.getArticle().getRawText() : targetSent;
        List<Map<String, Object>> hints = readListOfMaps(lesson.getVocabHintsJson());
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

        Attempt att = new Attempt();
        att.setLesson(lesson);
        att.setRound(2);
        att.setUserTranslation(rev);
        att.setMqmErrorsJson(mqmJson);
        att.setScoreSummaryJson(scoreJson);
        att.setNativePolish(polish);
        att.setReferenceTranslation(ref);
        att.setTargetSentence(targetSent);
        att.setIndependenceScore(independence);
        att.setRevealedHintsCount(revealed);
        att.setCreatedAt(now);
        att = attemptRepository.save(att);

        List<Map<String, Object>> savedCards = new ArrayList<>();
        List<Map<String, Object>> ankiCards = (List<Map<String, Object>>) res.getOrDefault("anki_cards", List.of());
        for (Map<String, Object> c : ankiCards) {
            String fv = String.valueOf(c.getOrDefault("front_vi", ""));
            String be = String.valueOf(c.getOrDefault("back_en", ""));
            String pos = String.valueOf(c.getOrDefault("pos", ""));
            String note = String.valueOf(c.getOrDefault("note", ""));
            Flashcard card = new Flashcard();
            card.setUserId(uid);
            card.setLesson(lesson);
            card.setFrontVi(fv);
            card.setBackEn(be);
            card.setPos(pos);
            card.setNote(note);
            card.setAnkiSynced(false);
            card.setCreatedAt(now);
            card = flashcardRepository.save(card);

            savedCards.add(Map.of("id", card.getId(), "lesson_id", lessonId, "front_vi", fv, "back_en", be, "pos", pos, "note", note, "anki_synced", false));
            supabaseClient.upsertFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, lesson.getArticle().getTitle(), fv, be, pos, note, false, now);
        }

        boolean enqueued = false;
        List<Map<String, Object>> remErrors = (List<Map<String, Object>>) res.getOrDefault("remaining_errors", List.of());
        boolean hasMajor = remErrors.stream().anyMatch(e -> "major".equalsIgnoreCase(String.valueOf(e.get("severity"))));
        if (hasMajor && !src.isBlank()) {
            String sourceVi = src.length() > 400 ? src.substring(0, 400) : src;
            String dueAt = nowDt.plus(3, ChronoUnit.DAYS).toString();
            RetranslationQueue rq = retranslationQueueRepository
                    .findByUserIdAndLessonIdAndSourceVi(uid, lessonId, sourceVi)
                    .orElse(null);
            if (rq == null) {
                rq = new RetranslationQueue();
                rq.setUserId(uid);
                rq.setLessonId(lessonId);
                rq.setLessonTitle(lesson.getArticle().getTitle());
                rq.setSourceVi(sourceVi);
                rq.setOriginalErrorsJson(mqmJson);
                rq.setCreatedAt(now);
            }
            rq.setOriginalTranslation(rev);
            rq.setOriginalNativePolish(polish);
            rq.setStage(0);
            rq.setDueAt(dueAt);
            rq.setCompleted(false);
            rq.setUpdatedAt(now);
            retranslationQueueRepository.save(rq);
            enqueued = true;
        }

        lesson.setStatus("completed");
        lessonRepository.save(lesson);
        studyLogService.recordStudyDay(uid, null);
        supabaseClient.upsertAttempt(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, lesson.getArticle().getTitle(), 2, rev, mqmJson, scoreJson, polish, ref, targetSent, now);

        res.put("saved_cards", savedCards);
        res.put("attempt_id", att.getId());
        res.put("independence_score", independence);
        res.put("revealed_hints_count", revealed);
        res.put("enqueued_retranslation", enqueued);
        return res;
    }

    @Override
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listReflections(String uid, int lessonId) {
        return reflectionRepository.findByLessonIdAndUserIdOrderByIdDesc(lessonId, uid)
                .stream().map(r -> Map.<String, Object>of(
                        "id", r.getId(),
                        "lesson_id", lessonId,
                        "attempt_id", r.getAttemptId() == null ? 0 : r.getAttemptId(),
                        "selected_errors", readStringList(r.getSelectedErrorsJson()),
                        "note", r.getNote(),
                        "created_at", r.getCreatedAt()
                )).toList();
    }

    @Override
    @Transactional
    public Map<String, Object> createReflection(String uid, int lessonId, Map<String, Object> body) throws Exception {
        List<String> selected = body.get("selected_errors") instanceof List<?> l ? l.stream().map(String::valueOf).limit(5).toList() : List.of();
        String note = String.valueOf(body.getOrDefault("note", "")).trim();
        if (selected.isEmpty() && note.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Hãy chọn lỗi hoặc ghi 1 câu rút kinh nghiệm.");
        Lesson lesson = lessonRepository.findByIdAndUserIdWithArticle(lessonId, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
        Integer attemptId = body.get("attempt_id") instanceof Number n ? n.intValue() : null;
        String now = Instant.now().toString();
        LessonReflection ref = new LessonReflection();
        ref.setUserId(uid);
        ref.setLesson(lesson);
        ref.setAttemptId(attemptId);
        ref.setSelectedErrorsJson(mapper.writeValueAsString(selected));
        ref.setNote(note);
        ref.setCreatedAt(now);
        ref = reflectionRepository.save(ref);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", ref.getId());
        out.put("lesson_id", lessonId);
        out.put("attempt_id", attemptId);
        out.put("selected_errors", selected);
        out.put("note", note);
        out.put("created_at", now);
        return out;
    }

    private List<Integer> saveArticlesAsLessons(List<Map<String, Object>> articles, boolean autoScaffold, String uid) {
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<String> known = findKnownVocabTerms(uid);
        String now = Instant.now().toString();
        List<Integer> ids = new ArrayList<>();
        for (Map<String, Object> art : articles) {
            Article a = new Article();
            a.setUserId(uid);
            a.setTitle(String.valueOf(art.get("title")));
            a.setSourceName(String.valueOf(art.get("source_name")));
            a.setSourceUrl(String.valueOf(art.get("source_url")));
            a.setAuthor(String.valueOf(art.get("author")));
            a.setRawText(String.valueOf(art.get("raw_text")));
            a.setWordCount(((Number) art.get("word_count")).intValue());
            a.setCoverKey("");
            a.setCreatedAt(now);
            a = articleRepository.save(a);

            Map<String, Object> sc = autoScaffold ? llmClient.generateScaffolding(a.getRawText(), cfg, known) : Map.of();
            @SuppressWarnings("unchecked")
            Map<String, Object> topic = (Map<String, Object>) sc.getOrDefault("topic_and_tone", Map.of());
            try {
                Lesson l = new Lesson();
                l.setArticle(a);
                l.setTopicDomain(String.valueOf(topic.getOrDefault("domain", "")));
                l.setTopicRegister(String.valueOf(topic.getOrDefault("register", "casual")));
                l.setVocabHintsJson(mapper.writeValueAsString(sc.getOrDefault("vocab_hints", List.of())));
                l.setGrammarHintsJson(mapper.writeValueAsString(sc.getOrDefault("grammar_hints", List.of())));
                l.setStatus("new");
                l.setCreatedAt(now);
                l = lessonRepository.save(l);
                ids.add(l.getId());
            } catch (Exception ignored) {}
        }
        return ids;
    }

    private List<String> findKnownVocabTerms(String uid) {
        return knownVocabRepository.findByUserIdOrderByIdDesc(uid, PageRequest.of(0, 80))
                .stream().map(KnownVocab::getTermEn).toList();
    }

    private Map<String, Object> serializeRss(RssSource r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.getId());
        m.put("name", r.getName());
        m.put("url", r.getUrl());
        m.put("description", r.getDescription());
        m.put("category", r.getCategory());
        m.put("auto_fetch", r.isAutoFetch());
        return m;
    }

    private Map<String, Object> serializeLesson(Lesson lesson) {
        Article a = lesson.getArticle();
        List<Map<String, Object>> attempts = attemptRepository.findByLessonIdOrderByIdAsc(lesson.getId())
                .stream().map(att -> {
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("id", att.getId());
                    m.put("round", att.getRound());
                    m.put("user_translation", att.getUserTranslation());
                    m.put("mqm_errors", readListOfMaps(att.getMqmErrorsJson()));
                    m.put("score_summary", readMap(att.getScoreSummaryJson()));
                    m.put("native_polish", att.getNativePolish());
                    m.put("reference_translation", att.getReferenceTranslation());
                    m.put("target_sentence", att.getTargetSentence());
                    m.put("independence_score", att.getIndependenceScore() == null ? 100 : att.getIndependenceScore());
                    m.put("revealed_hints_count", att.getRevealedHintsCount());
                    m.put("created_at", att.getCreatedAt());
                    return m;
                }).toList();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", lesson.getId());
        out.put("article_id", a.getId());
        out.put("title", a.getTitle());
        out.put("cover_url", null);
        out.put("source_name", a.getSourceName());
        out.put("source_url", a.getSourceUrl());
        out.put("author", a.getAuthor());
        out.put("raw_text", a.getRawText());
        out.put("word_count", a.getWordCount());
        out.put("topic_domain", lesson.getTopicDomain());
        out.put("topic_register", lesson.getTopicRegister());
        out.put("vocab_hints", readListOfMaps(lesson.getVocabHintsJson()));
        out.put("grammar_hints", readListOfMaps(lesson.getGrammarHintsJson()));
        out.put("status", lesson.getStatus());
        out.put("created_at", lesson.getCreatedAt());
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
