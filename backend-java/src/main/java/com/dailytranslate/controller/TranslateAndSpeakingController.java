package com.dailytranslate.controller;

import com.dailytranslate.config.ApiException;
import com.dailytranslate.security.RequestContext;
import com.dailytranslate.service.*;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@RestController
public class TranslateAndSpeakingController {
    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;
    private final SettingsService settingsService;
    private final LlmService llmService;
    private final StudyLogService studyLogService;
    private final SupabaseService supabaseService;

    public TranslateAndSpeakingController(JdbcTemplate jdbc, ObjectMapper mapper, SettingsService settingsService, LlmService llmService, StudyLogService studyLogService, SupabaseService supabaseService) {
        this.jdbc = jdbc;
        this.mapper = mapper;
        this.settingsService = settingsService;
        this.llmService = llmService;
        this.studyLogService = studyLogService;
        this.supabaseService = supabaseService;
    }

    @PostMapping("/api/translate")
    public Map<String, Object> translate(@RequestBody Map<String, String> body) {
        String text = body.getOrDefault("text", "").trim();
        if (text.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập văn bản cần dịch.");
        if (text.length() > 3000) throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Văn bản tối đa 3000 ký tự.");
        String src = "vi".equals(body.get("source_lang")) ? "vi" : "en";
        String tgt = "vi".equals(src) ? "en" : "vi";
        String tone = body.getOrDefault("tone", "Tự nhiên").trim();
        String uid = RequestContext.getUserId();
        Map<String, Object> res = llmService.translateText(text, src, tgt, tone, settingsService.getSettings(uid));
        if (!Boolean.TRUE.equals(res.get("offline"))) studyLogService.recordStudyDay(uid, null);
        return res;
    }

    @PostMapping("/api/vocab/explain")
    public Map<String, Object> explainVocab(@RequestBody Map<String, Object> body) {
        String term = String.valueOf(body.getOrDefault("term", "")).trim();
        if (term.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng cung cấp từ cần tra nghĩa.");
        return llmService.explainVocab(term, String.valueOf(body.getOrDefault("english_sentence", "")),
                String.valueOf(body.getOrDefault("vietnamese_context", "")), settingsService.getSettings(RequestContext.getUserId()));
    }

    @GetMapping("/api/speaking/sessions")
    public List<Map<String, Object>> listSpeakingSessions() {
        return jdbc.queryForList("SELECT * FROM speaking_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 30", RequestContext.getUserId())
                .stream().map(this::serializeSession).toList();
    }

    @PostMapping("/api/speaking/start")
    public Map<String, Object> startSpeaking(@RequestBody Map<String, Object> body) throws Exception {
        String uid = RequestContext.getUserId();
        String topic = String.valueOf(body.getOrDefault("topic", "Giao tiếp hằng ngày")).trim();
        String level = String.valueOf(body.getOrDefault("level", "A2-B1")).trim();
        int interval = body.get("eval_interval") instanceof Number n ? n.intValue() : 3;
        if (interval != 3 && interval != 5 && interval != 7) interval = 3;
        String sid = "spk_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
        String now = Instant.now().toString();
        Map<String, Object> greet = Map.of(
                "id", "m_" + UUID.randomUUID().toString().substring(0, 8),
                "role", "ai",
                "text", "Hi there! Let's chat about " + topic + ". How has your day been so far?",
                "vi_hint", "Chào bạn! Hãy chia sẻ ngắn gọn về ngày hôm nay của bạn nhé.",
                "created_at", now
        );
        String msgsJson = mapper.writeValueAsString(List.of(greet));
        jdbc.update("INSERT INTO speaking_sessions (id, user_id, topic, level, eval_interval, turns_count, messages_json, evaluations_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, ?, '[]', ?, ?)",
                sid, uid, topic, level, interval, msgsJson, now, now);
        Map<String, Object> row = jdbc.queryForMap("SELECT * FROM speaking_sessions WHERE id = ?", sid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseService.upsertSpeakingSession(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, row);
        return serializeSession(row);
    }

    @PostMapping("/api/speaking/turn")
    public Map<String, Object> speakingTurn(@RequestBody Map<String, String> body) throws Exception {
        String uid = RequestContext.getUserId();
        String sid = body.getOrDefault("session_id", "").trim();
        String userMsg = body.getOrDefault("user_message", "").trim();
        if (userMsg.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập hoặc nói câu trả lời.");
        List<Map<String, Object>> rows = jdbc.queryForList("SELECT * FROM speaking_sessions WHERE id = ? AND user_id = ?", sid, uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy buổi luyện nói.");
        Map<String, Object> row = rows.get(0);
        List<Map<String, Object>> messages = new ArrayList<>(readList(String.valueOf(row.get("messages_json"))));
        List<Map<String, Object>> evals = new ArrayList<>(readList(String.valueOf(row.get("evaluations_json"))));
        int turns = ((Number) row.get("turns_count")).intValue() + 1;
        int interval = ((Number) row.get("eval_interval")).intValue();
        String now = Instant.now().toString();
        String userMsgId = "m_" + UUID.randomUUID().toString().substring(0, 8);
        messages.add(Map.of("id", userMsgId, "role", "user", "text", userMsg, "created_at", now));

        Map<String, String> cfg = settingsService.getSettings(uid);
        Map<String, Object> aiRes = llmService.speakingReply(String.valueOf(row.get("topic")), String.valueOf(row.get("level")), userMsg, messages, cfg);
        Map<String, Object> aiMsg = Map.of(
                "id", "m_" + UUID.randomUUID().toString().substring(0, 8),
                "role", "ai",
                "text", String.valueOf(aiRes.getOrDefault("reply_en", "Could you tell me more?")),
                "vi_hint", String.valueOf(aiRes.getOrDefault("vi_hint", "")),
                "created_at", now
        );
        messages.add(aiMsg);

        Map<String, Object> newEval = null;
        if (turns % interval == 0) {
            List<String> userTurns = messages.stream().filter(m -> "user".equals(m.get("role"))).map(m -> String.valueOf(m.get("text"))).toList();
            List<String> recent = userTurns.subList(Math.max(0, userTurns.size() - interval), userTurns.size());
            Map<String, Object> evData = new LinkedHashMap<>(llmService.speakingEval(String.valueOf(row.get("topic")), String.valueOf(row.get("level")), recent, cfg));
            evData.put("id", "ev_" + UUID.randomUUID().toString().substring(0, 8));
            evData.put("after_turn", turns);
            evData.put("batch_size", recent.size());
            evData.put("after_message_id", userMsgId);
            evData.put("created_at", now);
            evals.add(evData);
            newEval = evData;
        }

        jdbc.update("UPDATE speaking_sessions SET turns_count = ?, messages_json = ?, evaluations_json = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                turns, mapper.writeValueAsString(messages), mapper.writeValueAsString(evals), now, sid, uid);
        studyLogService.recordStudyDay(uid, null);
        Map<String, Object> updated = jdbc.queryForMap("SELECT * FROM speaking_sessions WHERE id = ?", sid);
        supabaseService.upsertSpeakingSession(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, updated);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("session", serializeSession(updated));
        out.put("ai_message", aiMsg);
        out.put("evaluation", newEval);
        return out;
    }

    @DeleteMapping("/api/speaking/sessions/{sessionId}")
    public Map<String, Boolean> deleteSpeaking(@PathVariable String sessionId) {
        String uid = RequestContext.getUserId();
        jdbc.update("DELETE FROM speaking_sessions WHERE id = ? AND user_id = ?", sessionId, uid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseService.deleteSpeakingSession(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, sessionId);
        return Map.of("deleted", true);
    }

    private Map<String, Object> serializeSession(Map<String, Object> r) {
        return Map.of(
                "id", r.get("id"),
                "topic", r.get("topic"),
                "level", r.get("level"),
                "eval_interval", r.get("eval_interval"),
                "turns_count", r.get("turns_count"),
                "messages", readList(String.valueOf(r.get("messages_json"))),
                "evaluations", readList(String.valueOf(r.get("evaluations_json"))),
                "created_at", r.get("created_at"),
                "updated_at", r.get("updated_at")
        );
    }

    private List<Map<String, Object>> readList(String json) {
        try {
            return mapper.readValue(json == null || json.isBlank() ? "[]" : json, new TypeReference<>() {});
        } catch (Exception ex) { return List.of(); }
    }
}
