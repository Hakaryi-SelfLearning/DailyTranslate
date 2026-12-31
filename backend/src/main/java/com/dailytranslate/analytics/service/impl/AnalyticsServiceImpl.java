package com.dailytranslate.analytics.service.impl;

import com.dailytranslate.DatabaseInitializer;
import com.dailytranslate.analytics.entity.ErrorPatternCache;
import com.dailytranslate.analytics.entity.RetranslationQueue;
import com.dailytranslate.analytics.entity.UserProfile;
import com.dailytranslate.analytics.repository.ErrorPatternCacheRepository;
import com.dailytranslate.analytics.repository.RetranslationQueueRepository;
import com.dailytranslate.analytics.repository.UserProfileRepository;
import com.dailytranslate.analytics.service.AchievementsService;
import com.dailytranslate.analytics.service.AnalyticsService;
import com.dailytranslate.analytics.service.StudyLogService;
import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.flashcard.repository.FlashcardRepository;
import com.dailytranslate.lesson.entity.Attempt;
import com.dailytranslate.lesson.repository.AttemptRepository;
import com.dailytranslate.lesson.repository.LessonReflectionRepository;
import com.dailytranslate.lesson.repository.LessonRepository;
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
public class AnalyticsServiceImpl implements AnalyticsService {
    private static final Set<String> VALID_CEFR = Set.of("A2", "B1", "B2", "C1", "C2");
    private static final Map<Integer, Integer> RT_DAYS = Map.of(0, 3, 1, 7, 2, 21);

    private final LessonRepository lessonRepository;
    private final AttemptRepository attemptRepository;
    private final FlashcardRepository flashcardRepository;
    private final LessonReflectionRepository reflectionRepository;
    private final ErrorPatternCacheRepository errorPatternCacheRepository;
    private final RetranslationQueueRepository retranslationQueueRepository;
    private final UserProfileRepository userProfileRepository;
    private final ObjectMapper mapper;
    private final DatabaseInitializer dbInit;
    private final SettingsService settingsService;
    private final StudyLogService studyLogService;
    private final LlmClient llmClient;
    private final AchievementsService achievementsService;
    private final SupabaseClient supabaseClient;
    private final CloudHydrationService cloudHydrationService;

    public AnalyticsServiceImpl(
            LessonRepository lessonRepository,
            AttemptRepository attemptRepository,
            FlashcardRepository flashcardRepository,
            LessonReflectionRepository reflectionRepository,
            ErrorPatternCacheRepository errorPatternCacheRepository,
            RetranslationQueueRepository retranslationQueueRepository,
            UserProfileRepository userProfileRepository,
            ObjectMapper mapper,
            DatabaseInitializer dbInit,
            SettingsService settingsService,
            StudyLogService studyLogService,
            LlmClient llmClient,
            AchievementsService achievementsService,
            SupabaseClient supabaseClient,
            CloudHydrationService cloudHydrationService
    ) {
        this.lessonRepository = lessonRepository;
        this.attemptRepository = attemptRepository;
        this.flashcardRepository = flashcardRepository;
        this.reflectionRepository = reflectionRepository;
        this.errorPatternCacheRepository = errorPatternCacheRepository;
        this.retranslationQueueRepository = retranslationQueueRepository;
        this.userProfileRepository = userProfileRepository;
        this.mapper = mapper;
        this.dbInit = dbInit;
        this.settingsService = settingsService;
        this.studyLogService = studyLogService;
        this.llmClient = llmClient;
        this.achievementsService = achievementsService;
        this.supabaseClient = supabaseClient;
        this.cloudHydrationService = cloudHydrationService;
    }

    @Override
    @Transactional
    public Map<String, Object> getStreak(String uid) {
        cloudHydrationService.hydrateStudyLogs(uid);
        return studyLogService.computeStreak(uid);
    }

    @Override
    @Transactional
    public Map<String, Object> checkin(String uid, Map<String, String> body) {
        String dateOpt = body == null ? null : body.get("study_date");
        String actualDate = studyLogService.recordStudyDay(uid, dateOpt);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseClient.upsertStudyLog(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, actualDate, 1, Instant.now().toString());
        return studyLogService.computeStreak(uid);
    }

    @Override
    @Transactional
    public Map<String, Object> getAnalytics(String uid) {
        cloudHydrationService.hydrateAttempts(uid);
        cloudHydrationService.hydrateFlashcards(uid);
        long completed = lessonRepository.countByStatusAndArticleUserId("completed", uid);
        long totalLessons = lessonRepository.countByArticleUserId(uid);
        long totalFlashcards = flashcardRepository.countByLessonArticleUserId(uid);
        List<Attempt> attempts = attemptRepository.findAllByUserIdOrderByIdAsc(uid);

        int accErr = 0, fluErr = 0, majorErr = 0, minorErr = 0;
        List<Integer> accScores = new ArrayList<>(), fluScores = new ArrayList<>(), indScores = new ArrayList<>();
        List<Map<String, Object>> history = new ArrayList<>(), allErrs = new ArrayList<>();

        for (Attempt row : attempts) {
            String lessonTitle = row.getLesson().getArticle().getTitle();
            for (Map<String, Object> e : readListOfMaps(row.getMqmErrorsJson())) {
                String cat = String.valueOf(e.getOrDefault("category", "")).toLowerCase(Locale.ROOT);
                String sev = String.valueOf(e.getOrDefault("severity", "")).toLowerCase(Locale.ROOT);
                if (cat.contains("accuracy")) accErr++; else fluErr++;
                if ("major".equals(sev)) majorErr++; else minorErr++;
                Map<String, Object> copy = new LinkedHashMap<>(e);
                copy.put("lesson_title", lessonTitle);
                allErrs.add(copy);
            }
            if (row.getRound() == 2) {
                Map<String, Object> sc = readMap(row.getScoreSummaryJson());
                int acc = sc.get("accuracy_score") instanceof Number n ? n.intValue() : 0;
                int flu = sc.get("fluency_score") instanceof Number n ? n.intValue() : 0;
                accScores.add(acc);
                fluScores.add(flu);
                if (row.getIndependenceScore() != null) indScores.add(row.getIndependenceScore());
                history.add(Map.of(
                        "attempt_id", row.getId(), "lesson_title", lessonTitle,
                        "accuracy_score", acc, "fluency_score", flu,
                        "major_count", sc.get("major_count") instanceof Number n ? n.intValue() : 0,
                        "minor_count", sc.get("minor_count") instanceof Number n ? n.intValue() : 0,
                        "created_at", row.getCreatedAt()
                ));
            }
        }
        int avgAcc = accScores.isEmpty() ? 0 : Math.round((float) accScores.stream().mapToInt(i -> i).average().orElse(0));
        int avgFlu = fluScores.isEmpty() ? 0 : Math.round((float) fluScores.stream().mapToInt(i -> i).average().orElse(0));
        int avgInd = indScores.isEmpty() ? 100 : Math.round((float) indScores.stream().mapToInt(i -> i).average().orElse(100));

        List<Map<String, Object>> recentR2 = history.subList(Math.max(0, history.size() - 5), history.size());
        int recentAvg = recentR2.isEmpty() ? 0 : (int) Math.round(recentR2.stream().mapToDouble(m -> ((Number) m.get("accuracy_score")).doubleValue() / 2 + ((Number) m.get("fluency_score")).doubleValue() / 2).average().orElse(0));
        boolean suggestFade = recentR2.size() >= 5 && recentAvg >= 85;
        Map<String, Object> adaptive = new LinkedHashMap<>();
        adaptive.put("recent_avg_score", recentAvg);
        adaptive.put("recent_lessons_count", recentR2.size());
        adaptive.put("should_suggest_fade", suggestFade);
        adaptive.put("suggested_level", suggestFade ? (recentAvg >= 92 ? "hidden" : "vocab_only") : null);
        adaptive.put("avg_independence", avgInd);

        List<Map<String, Object>> reflections = reflectionRepository.findRecentByUserIdWithArticle(uid, PageRequest.of(0, 10))
                .stream().map(r -> Map.<String, Object>of(
                        "id", r.getId(),
                        "lesson_id", r.getLesson().getId(),
                        "lesson_title", r.getLesson().getArticle().getTitle(),
                        "attempt_id", r.getAttemptId() == null ? 0 : r.getAttemptId(),
                        "selected_errors", readStringList(r.getSelectedErrorsJson()),
                        "note", r.getNote(),
                        "created_at", r.getCreatedAt()
                )).toList();

        ErrorPatternCache cache = errorPatternCacheRepository.findById(uid).orElse(null);
        Map<String, Object> cachedPatterns = cache == null ? null : Map.of(
                "summary_vi", cache.getSummaryVi(),
                "patterns", readListOfMaps(cache.getPatternsJson()),
                "analyzed_error_count", cache.getAnalyzedErrorCount(),
                "updated_at", cache.getUpdatedAt()
        );

        Collections.reverse(allErrs);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("completed_lessons", completed);
        out.put("total_lessons", totalLessons);
        out.put("total_attempts", attempts.size());
        out.put("total_flashcards", totalFlashcards);
        out.put("avg_accuracy", avgAcc);
        out.put("avg_fluency", avgFlu);
        out.put("error_breakdown", Map.of("accuracy", accErr, "fluency", fluErr, "major", majorErr, "minor", minorErr));
        out.put("score_history", history.subList(Math.max(0, history.size() - 12), history.size()));
        out.put("recent_errors", allErrs.subList(0, Math.min(12, allErrs.size())));
        out.put("adaptive_scaffolding", adaptive);
        out.put("recent_reflections", reflections);
        out.put("cached_error_patterns", cachedPatterns);
        return out;
    }

    @Override
    @Transactional
    public Map<String, Object> analyzeErrorPatterns(String uid) throws Exception {
        List<Map<String, Object>> errors = collectErrors(uid);
        Map<String, Object> res = llmClient.analyzeErrorPatterns(errors, settingsService.getSettings(uid));
        String now = Instant.now().toString();

        ErrorPatternCache cache = errorPatternCacheRepository.findById(uid).orElse(new ErrorPatternCache());
        cache.setUserId(uid);
        cache.setPatternsJson(mapper.writeValueAsString(res.getOrDefault("patterns", List.of())));
        cache.setSummaryVi(String.valueOf(res.getOrDefault("summary_vi", "")));
        cache.setAnalyzedErrorCount(errors.size());
        cache.setUpdatedAt(now);
        errorPatternCacheRepository.save(cache);

        Map<String, Object> out = new LinkedHashMap<>(res);
        out.put("analyzed_error_count", errors.size());
        out.put("updated_at", now);
        return out;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, Object> generateDrill(String uid, Map<String, Object> body) {
        int count = (body != null && body.get("count") instanceof Number n) ? n.intValue() : 4;
        List<Map<String, Object>> patterns = errorPatternCacheRepository.findById(uid)
                .map(c -> readListOfMaps(c.getPatternsJson()))
                .orElse(List.of());
        return llmClient.generateDrill(patterns, count, settingsService.getSettings(uid));
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, Object> gradeDrill(String uid, Map<String, Object> body) {
        List<Map<String, Object>> items = body.get("items") instanceof List<?> l ? (List<Map<String, Object>>) l : List.of();
        if (items.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Không có câu Drill nào để chấm.");
        Map<String, Object> res = llmClient.gradeDrill(items, settingsService.getSettings(uid));
        studyLogService.recordStudyDay(uid, null);
        return res;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, Object> getDueRetranslations(String uid, boolean includeUpcoming) {
        String now = Instant.now().toString();
        long totalPending = retranslationQueueRepository.countByUserIdAndCompletedFalse(uid);
        long dueCount = retranslationQueueRepository.countByUserIdAndCompletedFalseAndDueAtLessThanEqual(uid, now);
        PageRequest limit = PageRequest.of(0, 20);
        List<RetranslationQueue> rows = includeUpcoming
                ? retranslationQueueRepository.findByUserIdAndCompletedFalseOrderByDueAtAsc(uid, limit)
                : retranslationQueueRepository.findByUserIdAndCompletedFalseAndDueAtLessThanEqualOrderByDueAtAsc(uid, now, limit);
        List<Map<String, Object>> items = rows.stream().map(r -> {
            int stage = r.getStage();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.getId());
            m.put("lesson_id", r.getLessonId());
            m.put("lesson_title", r.getLessonTitle());
            m.put("source_vi", r.getSourceVi());
            m.put("original_translation", r.getOriginalTranslation());
            m.put("original_native_polish", r.getOriginalNativePolish());
            m.put("original_errors", readListOfMaps(r.getOriginalErrorsJson()));
            m.put("stage", stage);
            m.put("stage_days", RT_DAYS.getOrDefault(stage, 21));
            m.put("due_at", r.getDueAt());
            m.put("is_due", r.getDueAt().compareTo(now) <= 0);
            m.put("last_score", r.getLastScore());
            m.put("completed", r.isCompleted());
            return m;
        }).toList();
        return Map.of("due_count", dueCount, "total_pending", totalPending, "items", items);
    }

    @Override
    @Transactional
    public Map<String, Object> submitRetranslation(String uid, int itemId, Map<String, String> body) {
        String newTr = body.getOrDefault("user_translation", "").trim();
        if (newTr.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản dịch lại.");
        RetranslationQueue row = retranslationQueueRepository.findByIdAndUserId(itemId, uid)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy câu thử thách dịch lại."));
        Map<String, Object> eval = llmClient.evaluateRetranslation(
                row.getSourceVi(), newTr,
                row.getOriginalTranslation(),
                row.getOriginalNativePolish(),
                settingsService.getSettings(uid)
        );
        int acc = ((Number) eval.get("accuracy_score")).intValue();
        int flu = ((Number) eval.get("fluency_score")).intValue();
        double avg = (acc + flu) / 2.0;
        boolean passed = Boolean.TRUE.equals(eval.get("improved")) || avg >= 75;
        int currStage = row.getStage();
        int newStage = passed ? currStage + 1 : currStage;
        boolean completed = newStage >= 3;
        Instant nowDt = Instant.now();
        String nextDue = completed ? null : nowDt.plus(passed ? RT_DAYS.getOrDefault(newStage, 21) : 2, ChronoUnit.DAYS).toString();

        row.setStage(newStage);
        row.setDueAt(nextDue == null ? nowDt.toString() : nextDue);
        row.setLastScore((int) Math.round(avg));
        row.setLastAttemptText(newTr);
        row.setCompleted(completed);
        row.setUpdatedAt(nowDt.toString());
        retranslationQueueRepository.save(row);

        studyLogService.recordStudyDay(uid, null);
        Map<String, Object> out = new LinkedHashMap<>(eval);
        out.put("passed", passed);
        out.put("original_translation", row.getOriginalTranslation());
        out.put("original_native_polish", row.getOriginalNativePolish());
        out.put("new_translation", newTr);
        out.put("previous_stage", currStage);
        out.put("new_stage", newStage);
        out.put("next_due_at", nextDue);
        out.put("completed", completed);
        return out;
    }

    @Override
    @Transactional
    public Map<String, Object> getProfile(String uid, Map<String, String> userInfo) {
        dbInit.ensureUserSeeded(uid);
        cloudHydrationService.hydrateAll(uid);
        return achievementsService.evaluateProfile(uid, userInfo);
    }

    @Override
    @Transactional
    public Map<String, Object> updateProfile(String uid, Map<String, String> userInfo, Map<String, Object> body) {
        String scope = uid.isEmpty() ? "guest" : uid;
        String displayName = String.valueOf(body.getOrDefault("display_name", "")).trim();
        if (displayName.length() > 60) displayName = displayName.substring(0, 60);
        String bio = String.valueOf(body.getOrDefault("bio", "")).trim();
        if (bio.length() > 240) bio = bio.substring(0, 240);
        String cefr = String.valueOf(body.getOrDefault("target_cefr", "B2")).trim().toUpperCase(Locale.ROOT);
        if (!VALID_CEFR.contains(cefr)) throw new ApiException(HttpStatus.BAD_REQUEST, "Mục tiêu CEFR không hợp lệ (chọn A2–C2).");
        int goal = body.get("daily_goal_minutes") instanceof Number n ? Math.max(5, Math.min(180, n.intValue())) : 15;
        String emoji = String.valueOf(body.getOrDefault("avatar_emoji", "🎓")).trim();
        if (emoji.isEmpty()) emoji = "🎓";

        UserProfile profile = userProfileRepository.findById(scope).orElse(new UserProfile());
        profile.setUserId(scope);
        profile.setDisplayName(displayName);
        profile.setBio(bio);
        profile.setTargetCefr(cefr);
        profile.setDailyGoalMinutes(goal);
        profile.setAvatarEmoji(emoji);
        profile.setUpdatedAt(Instant.now().toString());
        userProfileRepository.save(profile);

        return achievementsService.evaluateProfile(uid, userInfo);
    }

    private List<Map<String, Object>> collectErrors(String uid) {
        List<Attempt> rows = attemptRepository.findRecentByUserId(uid, PageRequest.of(0, 30));
        List<Map<String, Object>> errs = new ArrayList<>();
        for (Attempt r : rows) {
            String title = r.getLesson().getArticle().getTitle();
            for (Map<String, Object> e : readListOfMaps(r.getMqmErrorsJson())) {
                Map<String, Object> copy = new LinkedHashMap<>(e);
                copy.put("lesson_title", title);
                errs.add(copy);
                if (errs.size() >= 40) return errs;
            }
        }
        return errs;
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
