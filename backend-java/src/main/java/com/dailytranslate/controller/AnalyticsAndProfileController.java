package com.dailytranslate.controller;

import com.dailytranslate.config.ApiException;
import com.dailytranslate.config.DatabaseInitializer;
import com.dailytranslate.security.RequestContext;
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
public class AnalyticsAndProfileController {
    private static final Set<String> VALID_CEFR = Set.of("A2", "B1", "B2", "C1", "C2");
    private static final Map<Integer, Integer> RT_DAYS = Map.of(0, 3, 1, 7, 2, 21);

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final DatabaseInitializer dbInit;
    private final SettingsService settingsService;
    private final StudyLogService studyLogService;
    private final LlmService llmService;
    private final AchievementsService achievementsService;
    private final SupabaseService supabaseService;

    public AnalyticsAndProfileController(
            JdbcTemplate jdbc, ObjectMapper mapper, DatabaseInitializer dbInit,
            SettingsService settingsService, StudyLogService studyLogService,
            LlmService llmService, AchievementsService achievementsService,
            SupabaseService supabaseService
    ) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.dbInit = dbInit;
        this.settingsService = settingsService;
        this.studyLogService = studyLogService;
        this.llmService = llmService;
        this.achievementsService = achievementsService;
        this.supabaseService = supabaseService;
    }

    @GetMapping("/api/streak")
    public Map<String, Object> getStreak() {
        return studyLogService.computeStreak(RequestContext.getUserId());
    }

    @PostMapping("/api/streak/checkin")
    public Map<String, Object> checkin(@RequestBody(required = false) Map<String, String> body) {
        String uid = RequestContext.getUserId();
        String dateOpt = body == null ? null : body.get("study_date");
        String actualDate = studyLogService.recordStudyDay(uid, dateOpt);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseService.upsertStudyLog(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, actualDate, 1, Instant.now().toString());
        return studyLogService.computeStreak(uid);
    }

    @GetMapping("/api/analytics")
    public Map<String, Object> getAnalytics() {
        String uid = RequestContext.getUserId();
        int completed = count("SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.status = 'completed' AND a.user_id = ?", uid);
        int totalLessons = count("SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?", uid);
        int totalFlashcards = count("SELECT COUNT(*) FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?", uid);
        List<Map<String, Object>> attempts = jdbc.queryForList(
                "SELECT att.*, a.title AS lesson_title FROM attempts att JOIN lessons l ON l.id = att.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ? ORDER BY att.id ASC", uid
        );
        int accErr = 0, fluErr = 0, majorErr = 0, minorErr = 0;
        List<Integer> accScores = new ArrayList<>(), fluScores = new ArrayList<>(), indScores = new ArrayList<>();
        List<Map<String, Object>> history = new ArrayList<>(), allErrs = new ArrayList<>();

        for (Map<String, Object> row : attempts) {
            for (Map<String, Object> e : readListOfMaps(String.valueOf(row.get("mqm_errors_json")))) {
                String cat = String.valueOf(e.getOrDefault("category", "")).toLowerCase(Locale.ROOT);
                String sev = String.valueOf(e.getOrDefault("severity", "")).toLowerCase(Locale.ROOT);
                if (cat.contains("accuracy")) accErr++; else fluErr++;
                if ("major".equals(sev)) majorErr++; else minorErr++;
                Map<String, Object> copy = new LinkedHashMap<>(e);
                copy.put("lesson_title", row.get("lesson_title"));
                allErrs.add(copy);
            }
            if (((Number) row.get("round")).intValue() == 2) {
                Map<String, Object> sc = readMap(String.valueOf(row.get("score_summary_json")));
                int acc = sc.get("accuracy_score") instanceof Number n ? n.intValue() : 0;
                int flu = sc.get("fluency_score") instanceof Number n ? n.intValue() : 0;
                accScores.add(acc);
                fluScores.add(flu);
                if (row.get("independence_score") instanceof Number n) indScores.add(n.intValue());
                history.add(Map.of(
                        "attempt_id", row.get("id"), "lesson_title", row.get("lesson_title"),
                        "accuracy_score", acc, "fluency_score", flu,
                        "major_count", sc.get("major_count") instanceof Number n ? n.intValue() : 0,
                        "minor_count", sc.get("minor_count") instanceof Number n ? n.intValue() : 0,
                        "created_at", row.get("created_at")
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

        List<Map<String, Object>> reflections = jdbc.queryForList(
                "SELECT r.*, a.title AS lesson_title FROM lesson_reflections r JOIN lessons l ON l.id = r.lesson_id JOIN articles a ON a.id = l.article_id WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 10", uid
        ).stream().map(r -> Map.<String, Object>of(
                "id", r.get("id"), "lesson_id", r.get("lesson_id"), "lesson_title", r.get("lesson_title"),
                "attempt_id", r.get("attempt_id") == null ? 0 : r.get("attempt_id"),
                "selected_errors", readStringList(String.valueOf(r.get("selected_errors_json"))),
                "note", String.valueOf(r.get("note")), "created_at", r.get("created_at")
        )).toList();

        List<Map<String, Object>> cacheRows = jdbc.queryForList("SELECT * FROM error_pattern_cache WHERE user_id = ?", uid);
        Map<String, Object> cachedPatterns = cacheRows.isEmpty() ? null : Map.of(
                "summary_vi", cacheRows.get(0).get("summary_vi"),
                "patterns", readListOfMaps(String.valueOf(cacheRows.get(0).get("patterns_json"))),
                "analyzed_error_count", cacheRows.get(0).get("analyzed_error_count"),
                "updated_at", cacheRows.get(0).get("updated_at")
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

    @PostMapping("/api/analytics/error-patterns")
    public Map<String, Object> analyzeErrorPatterns() throws Exception {
        String uid = RequestContext.getUserId();
        List<Map<String, Object>> errors = collectErrors(uid);
        Map<String, Object> res = llmService.analyzeErrorPatterns(errors, settingsService.getSettings(uid));
        String now = Instant.now().toString();
        jdbc.update(
                "INSERT INTO error_pattern_cache (user_id, patterns_json, summary_vi, analyzed_error_count, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET patterns_json = excluded.patterns_json, summary_vi = excluded.summary_vi, analyzed_error_count = excluded.analyzed_error_count, updated_at = excluded.updated_at",
                uid, mapper.writeValueAsString(res.getOrDefault("patterns", List.of())),
                String.valueOf(res.getOrDefault("summary_vi", "")), errors.size(), now
        );
        Map<String, Object> out = new LinkedHashMap<>(res);
        out.put("analyzed_error_count", errors.size());
        out.put("updated_at", now);
        return out;
    }

    @PostMapping("/api/drills/generate")
    public Map<String, Object> generateDrill(@RequestBody(required = false) Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        int count = (body != null && body.get("count") instanceof Number n) ? n.intValue() : 4;
        List<Map<String, Object>> cacheRows = jdbc.queryForList("SELECT patterns_json FROM error_pattern_cache WHERE user_id = ?", uid);
        List<Map<String, Object>> patterns = cacheRows.isEmpty() ? List.of() : readListOfMaps(String.valueOf(cacheRows.get(0).get("patterns_json")));
        return llmService.generateDrill(patterns, count, settingsService.getSettings(uid));
    }

    @PostMapping("/api/drills/grade")
    @SuppressWarnings("unchecked")
    public Map<String, Object> gradeDrill(@RequestBody Map<String, Object> body) {
        List<Map<String, Object>> items = body.get("items") instanceof List<?> l ? (List<Map<String, Object>>) l : List.of();
        if (items.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Không có câu Drill nào để chấm.");
        String uid = RequestContext.getUserId();
        Map<String, Object> res = llmService.gradeDrill(items, settingsService.getSettings(uid));
        studyLogService.recordStudyDay(uid, null);
        return res;
    }

    @GetMapping("/api/retranslation/due")
    public Map<String, Object> getDueRetranslations(@RequestParam(defaultValue = "false") boolean includeUpcoming) {
        String uid = RequestContext.getUserId();
        String now = Instant.now().toString();
        int totalPending = count("SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND completed = 0", uid);
        int dueCount = count("SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND completed = 0 AND due_at <= '" + now + "'", uid);
        List<Map<String, Object>> rows = includeUpcoming
                ? jdbc.queryForList("SELECT * FROM retranslation_queue WHERE user_id = ? AND completed = 0 ORDER BY due_at ASC LIMIT 20", uid)
                : jdbc.queryForList("SELECT * FROM retranslation_queue WHERE user_id = ? AND completed = 0 AND due_at <= ? ORDER BY due_at ASC LIMIT 20", uid, now);
        List<Map<String, Object>> items = rows.stream().map(r -> {
            int stage = ((Number) r.get("stage")).intValue();
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.get("id"));
            m.put("lesson_id", r.get("lesson_id"));
            m.put("lesson_title", r.get("lesson_title"));
            m.put("source_vi", r.get("source_vi"));
            m.put("original_translation", r.get("original_translation"));
            m.put("original_native_polish", r.get("original_native_polish"));
            m.put("original_errors", readListOfMaps(String.valueOf(r.get("original_errors_json"))));
            m.put("stage", stage);
            m.put("stage_days", RT_DAYS.getOrDefault(stage, 21));
            m.put("due_at", r.get("due_at"));
            m.put("is_due", String.valueOf(r.get("due_at")).compareTo(now) <= 0);
            m.put("last_score", r.get("last_score"));
            m.put("completed", ((Number) r.get("completed")).intValue() != 0);
            return m;
        }).toList();
        return Map.of("due_count", dueCount, "total_pending", totalPending, "items", items);
    }

    @PostMapping("/api/retranslation/{itemId}/submit")
    public Map<String, Object> submitRetranslation(@PathVariable int itemId, @RequestBody Map<String, String> body) {
        String uid = RequestContext.getUserId();
        String newTr = body.getOrDefault("user_translation", "").trim();
        if (newTr.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập bản dịch lại.");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM retranslation_queue WHERE id = ? AND user_id = ?", itemId, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy câu thử thách dịch lại.");
        Map<String, Object> row = rows.get(0);
        Map<String, Object> eval = llmService.evaluateRetranslation(
                String.valueOf(row.get("source_vi")), newTr,
                String.valueOf(row.get("original_translation")),
                String.valueOf(row.get("original_native_polish")),
                settingsService.getSettings(uid)
        );
        int acc = ((Number) eval.get("accuracy_score")).intValue();
        int flu = ((Number) eval.get("fluency_score")).intValue();
        double avg = (acc + flu) / 2.0;
        boolean passed = Boolean.TRUE.equals(eval.get("improved")) || avg >= 75;
        int currStage = ((Number) row.get("stage")).intValue();
        int newStage = passed ? currStage + 1 : currStage;
        boolean completed = newStage >= 3;
        Instant nowDt = Instant.now();
        String nextDue = completed ? null : nowDt.plus(passed ? RT_DAYS.getOrDefault(newStage, 21) : 2, ChronoUnit.DAYS).toString();
        jdbc.update("UPDATE retranslation_queue SET stage = ?, due_at = ?, last_score = ?, last_attempt_text = ?, completed = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                newStage, nextDue == null ? nowDt.toString() : nextDue, (int) Math.round(avg), newTr, completed ? 1 : 0, nowDt.toString(), itemId, uid);
        studyLogService.recordStudyDay(uid, null);
        Map<String, Object> out = new LinkedHashMap<>(eval);
        out.put("passed", passed);
        out.put("original_translation", row.get("original_translation"));
        out.put("original_native_polish", row.get("original_native_polish"));
        out.put("new_translation", newTr);
        out.put("previous_stage", currStage);
        out.put("new_stage", newStage);
        out.put("next_due_at", nextDue);
        out.put("completed", completed);
        return out;
    }

    @GetMapping("/api/profile")
    public Map<String, Object> getProfile() {
        String uid = RequestContext.getUserId();
        dbInit.ensureUserSeeded(uid);
        return achievementsService.evaluateProfile(uid, RequestContext.getUserInfo());
    }

    @PutMapping("/api/profile")
    public Map<String, Object> updateProfile(@RequestBody Map<String, Object> body) {
        String uid = RequestContext.getUserId();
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
        jdbc.update(
                "INSERT INTO user_profiles (user_id, display_name, bio, target_cefr, daily_goal_minutes, avatar_emoji, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name, bio = excluded.bio, target_cefr = excluded.target_cefr, daily_goal_minutes = excluded.daily_goal_minutes, avatar_emoji = excluded.avatar_emoji, updated_at = excluded.updated_at",
                scope, displayName, bio, cefr, goal, emoji, Instant.now().toString()
        );
        return achievementsService.evaluateProfile(uid, RequestContext.getUserInfo());
    }

    @GetMapping("/api/settings")
    public Map<String, String> getSettings() {
        return settingsService.getPublicSettings(RequestContext.getUserId());
    }

    @PostMapping("/api/settings")
    public Map<String, String> saveSettings(@RequestBody Map<String, String> body) {
        String uid = RequestContext.getUserId();
        settingsService.saveSettings(uid, body);
        return settingsService.getPublicSettings(uid);
    }

    private List<Map<String, Object>> collectErrors(String uid) {
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT att.mqm_errors_json, a.title AS lesson_title FROM attempts att JOIN lessons l ON l.id = att.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ? ORDER BY att.id DESC LIMIT 30", uid
        );
        List<Map<String, Object>> errs = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            for (Map<String, Object> e : readListOfMaps(String.valueOf(r.get("mqm_errors_json")))) {
                Map<String, Object> copy = new LinkedHashMap<>(e);
                copy.put("lesson_title", r.get("lesson_title"));
                errs.add(copy);
                if (errs.size() >= 40) return errs;
            }
        }
        return errs;
    }

    private int count(String sql, String uid) {
        Integer n = jdbc.queryForObject(sql, Integer.class, uid);
        return n == null ? 0 : n;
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
