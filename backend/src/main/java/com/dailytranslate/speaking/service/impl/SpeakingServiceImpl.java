package com.dailytranslate.speaking.service.impl;

import com.dailytranslate.analytics.service.StudyLogService;
import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.settings.client.LlmClient;
import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.service.CloudHydrationService;
import com.dailytranslate.settings.service.SettingsService;
import com.dailytranslate.speaking.repository.SpeakingRepository;
import com.dailytranslate.speaking.service.SpeakingService;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

@Service
public class SpeakingServiceImpl implements SpeakingService {
    private final SpeakingRepository speakingRepository;
    private final ObjectMapper mapper;
    private final SettingsService settingsService;
    private final LlmClient llmClient;
    private final StudyLogService studyLogService;
    private final SupabaseClient supabaseClient;
    private final CloudHydrationService cloudHydrationService;

    public SpeakingServiceImpl(
            SpeakingRepository speakingRepository,
            ObjectMapper mapper,
            SettingsService settingsService,
            LlmClient llmClient,
            StudyLogService studyLogService,
            SupabaseClient supabaseClient,
            CloudHydrationService cloudHydrationService
    ) {
        this.speakingRepository = speakingRepository;
        this.mapper = mapper;
        this.settingsService = settingsService;
        this.llmClient = llmClient;
        this.studyLogService = studyLogService;
        this.supabaseClient = supabaseClient;
        this.cloudHydrationService = cloudHydrationService;
    }

    @Override
    public Map<String, Object> translate(String uid, Map<String, String> body) {
        String text = body.getOrDefault("text", "").trim();
        if (text.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập văn bản cần dịch.");
        if (text.length() > 3000) throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Văn bản tối đa 3000 ký tự.");
        String src = "vi".equals(body.get("source_lang")) ? "vi" : "en";
        String tgt = "vi".equals(src) ? "en" : "vi";
        String tone = body.getOrDefault("tone", "Tự nhiên").trim();
        Map<String, Object> res = llmClient.translateText(text, src, tgt, tone, settingsService.getSettings(uid));
        if (!Boolean.TRUE.equals(res.get("offline"))) studyLogService.recordStudyDay(uid, null);
        return res;
    }

    @Override
    public Map<String, Object> explainVocab(String uid, Map<String, Object> body) {
        String term = String.valueOf(body.getOrDefault("term", "")).trim();
        if (term.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng cung cấp từ cần tra nghĩa.");
        return llmClient.explainVocab(
                term,
                String.valueOf(body.getOrDefault("english_sentence", "")),
                String.valueOf(body.getOrDefault("vietnamese_context", "")),
                settingsService.getSettings(uid)
        );
    }

    @Override
    public List<Map<String, Object>> listSessions(String uid) {
        cloudHydrationService.hydrateSpeakingSessions(uid);
        return speakingRepository.findSessionsByUser(uid).stream().map(this::serializeSession).toList();
    }

    @Override
    public Map<String, Object> startSession(String uid, Map<String, Object> body) throws Exception {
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
        speakingRepository.insertSession(sid, uid, topic, level, interval, mapper.writeValueAsString(List.of(greet)), now);
        Map<String, Object> row = speakingRepository.findSessionById(sid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseClient.upsertSpeakingSession(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, row);
        return serializeSession(row);
    }

    @Override
    public Map<String, Object> submitTurn(String uid, Map<String, String> body) throws Exception {
        String sid = body.getOrDefault("session_id", "").trim();
        String userMsg = body.getOrDefault("user_message", "").trim();
        if (userMsg.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập hoặc nói câu trả lời.");
        List<Map<String, Object>> rows = speakingRepository.findSessionByIdAndUser(sid, uid);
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
        Map<String, Object> aiRes = llmClient.speakingReply(String.valueOf(row.get("topic")), String.valueOf(row.get("level")), userMsg, messages, cfg);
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
            Map<String, Object> evData = new LinkedHashMap<>(llmClient.speakingEval(String.valueOf(row.get("topic")), String.valueOf(row.get("level")), recent, cfg));
            evData.put("id", "ev_" + UUID.randomUUID().toString().substring(0, 8));
            evData.put("after_turn", turns);
            evData.put("batch_size", recent.size());
            evData.put("after_message_id", userMsgId);
            evData.put("created_at", now);
            evals.add(evData);
            newEval = evData;
        }

        speakingRepository.updateSessionTurn(sid, uid, turns, mapper.writeValueAsString(messages), mapper.writeValueAsString(evals), now);
        studyLogService.recordStudyDay(uid, null);
        Map<String, Object> updated = speakingRepository.findSessionById(sid);
        supabaseClient.upsertSpeakingSession(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, updated);

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("session", serializeSession(updated));
        out.put("ai_message", aiMsg);
        out.put("evaluation", newEval);
        return out;
    }

    @Override
    public void deleteSession(String uid, String sessionId) {
        speakingRepository.deleteSession(sessionId, uid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseClient.deleteSpeakingSession(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, sessionId);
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
