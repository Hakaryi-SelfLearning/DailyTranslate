package com.dailytranslate.settings.client;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Multi-provider LLM service (Gemini / Anthropic / OpenAI) with complete offline fallbacks
 * so learners and automated tests work cleanly even without an API key configured.
 */
@Component
public class LlmClient {
    private static final Pattern JSON_FENCE_RE = Pattern.compile("```(?:json)?\\s*([\\s\\S]*?)```");
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(10))
            .build();

    public LlmClient(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    private Map<String, Object> callJson(Map<String, String> cfg, String modelOverride, String systemPrompt, String userPrompt) throws Exception {
        String apiKey = cfg.getOrDefault("api_key", "").trim();
        String provider = cfg.getOrDefault("provider", "gemini").trim().toLowerCase(Locale.ROOT);
        String model = (modelOverride != null && !modelOverride.isBlank())
                ? modelOverride.trim()
                : cfg.getOrDefault("step2_model", "gemini-3.8-flash");

        String rawText;
        if ("anthropic".equals(provider)) {
            String body = mapper.writeValueAsString(Map.of(
                    "model", model,
                    "max_tokens", 2048,
                    "system", systemPrompt,
                    "messages", List.of(Map.of("role", "user", "content", userPrompt))
            ));
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.anthropic.com/v1/messages"))
                    .timeout(Duration.ofSeconds(28))
                    .header("x-api-key", apiKey)
                    .header("anthropic-version", "2023-06-01")
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) throw new RuntimeException("Anthropic HTTP " + resp.statusCode());
            rawText = mapper.readTree(resp.body()).path("content").get(0).path("text").asText("{}");
        } else if ("openai".equals(provider)) {
            String body = mapper.writeValueAsString(Map.of(
                    "model", model,
                    "response_format", Map.of("type", "json_object"),
                    "messages", List.of(
                            Map.of("role", "system", "content", systemPrompt),
                            Map.of("role", "user", "content", userPrompt)
                    )
            ));
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.openai.com/v1/chat/completions"))
                    .timeout(Duration.ofSeconds(28))
                    .header("Authorization", "Bearer " + apiKey)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) throw new RuntimeException("OpenAI HTTP " + resp.statusCode());
            rawText = mapper.readTree(resp.body()).path("choices").get(0).path("message").path("content").asText("{}");
        } else {
            String endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + apiKey;
            String body = mapper.writeValueAsString(Map.of(
                    "systemInstruction", Map.of("parts", List.of(Map.of("text", systemPrompt))),
                    "contents", List.of(Map.of("parts", List.of(Map.of("text", userPrompt)))),
                    "generationConfig", Map.of("responseMimeType", "application/json", "temperature", 0.35)
            ));
            HttpRequest req = HttpRequest.newBuilder(URI.create(endpoint))
                    .timeout(Duration.ofSeconds(28))
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body))
                    .build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) throw new RuntimeException("Gemini HTTP " + resp.statusCode());
            rawText = mapper.readTree(resp.body()).path("candidates").get(0).path("content").path("parts").get(0).path("text").asText("{}");
        }
        return parseJsonObject(rawText);
    }

    private Map<String, Object> parseJsonObject(String text) throws Exception {
        String cleaned = text.trim();
        Matcher m = JSON_FENCE_RE.matcher(cleaned);
        if (m.find()) cleaned = m.group(1).trim();
        return mapper.readValue(cleaned, new TypeReference<Map<String, Object>>() {});
    }

    private boolean hasKey(Map<String, String> cfg) {
        return cfg != null && !cfg.getOrDefault("api_key", "").trim().isEmpty();
    }

    @SuppressWarnings("unchecked")
    private List<Map<String, Object>> filterKnownVocab(List<Map<String, Object>> hints, List<String> knownTerms) {
        if (knownTerms == null || knownTerms.isEmpty() || hints == null) return hints == null ? List.of() : hints;
        Set<String> norm = new HashSet<>();
        for (String t : knownTerms) {
            if (t != null && !t.isBlank()) norm.add(t.trim().toLowerCase(Locale.ROOT));
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> h : hints) {
            String raw = String.valueOf(h.getOrDefault("en_suggestion", "")).trim().toLowerCase(Locale.ROOT);
            if (norm.contains(raw)) continue;
            String[] parts = raw.split("/");
            boolean allKnown = parts.length > 0;
            for (String p : parts) {
                if (!norm.contains(p.trim())) {
                    allKnown = false;
                    break;
                }
            }
            if (!allKnown) out.add(h);
        }
        return out;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> generateScaffolding(String viText, Map<String, String> cfg, List<String> knownTerms) {
        Map<String, Object> data;
        if (!hasKey(cfg)) {
            data = offlineScaffolding(viText);
        } else {
            try {
                String prompt = "Vietnamese passage:\n\n" + viText;
                if (knownTerms != null && !knownTerms.isEmpty()) {
                    prompt += "\n\nKnown vocabulary to EXCLUDE from vocab_hints:\n" + String.join(", ", knownTerms.stream().limit(80).toList());
                }
                data = callJson(cfg, cfg.get("step1_model"),
                        "You are an expert Vietnamese-to-English translation pedagogy assistant. Return flat JSON with keys: topic_and_tone {domain, register}, vocab_hints [{vi_phrase, en_suggestion, pos, cefr_sense, collocation_note, example_en}], grammar_hints [{vi_trigger_sentence, structure_frame, grammar_point, usage_tip}]. NEVER include full translation.",
                        prompt);
            } catch (Exception ex) {
                data = offlineScaffolding(viText);
            }
        }
        data.remove("hidden_reference");
        List<Map<String, Object>> vh = (List<Map<String, Object>>) data.getOrDefault("vocab_hints", List.of());
        data.put("vocab_hints", filterKnownVocab(vh, knownTerms));
        return data;
    }

    private Map<String, Object> offlineScaffolding(String viText) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("topic_and_tone", Map.of("domain", "Đời sống & Góc nhìn cá nhân (Chế độ Offline)", "register", "reflective"));
        out.put("vocab_hints", new ArrayList<>(List.of(
                Map.of("vi_phrase", "nhịp sống hằng ngày", "en_suggestion", "daily rhythm / everyday routine",
                        "pos", "noun phrase", "cefr_sense", "B2",
                        "collocation_note", "Dùng 'daily rhythm' khi nói về cảm nhận nhịp độ cuộc sống.",
                        "example_en", "Stepping away from our daily rhythm helps clear the mind."),
                Map.of("vi_phrase", "nhận ra điều quan trọng", "en_suggestion", "come to realize what truly matters",
                        "pos", "verb phrase", "cefr_sense", "B2",
                        "collocation_note", "'come to realize' diễn tả quá trình ngộ ra tự nhiên hơn.",
                        "example_en", "I came to realize what truly matters in life."),
                Map.of("vi_phrase", "dành thời gian cho", "en_suggestion", "carve out time",
                        "pos", "verb phrase", "cefr_sense", "B2",
                        "collocation_note", "Mang sắc thái chủ động sắp xếp giữa lịch trình bận rộn.",
                        "example_en", "Try to carve out time for quiet reflection.")
        )));
        out.put("grammar_hints", List.of(
                Map.of("vi_trigger_sentence", viText.length() > 120 ? viText.substring(0, 120) : viText,
                        "structure_frame", "When [S + V], [main S] began to [V]...",
                        "grammar_point", "Mệnh đề thời gian mở đầu câu",
                        "usage_tip", "Giữ thì quá khứ hoặc hiện tại nhất quán xuyên suốt đoạn văn.")
        ));
        return out;
    }

    public Map<String, Object> diagnoseRound1(String viText, String userDraft, List<Map<String, Object>> vocabHints, Map<String, String> cfg) {
        if (!hasKey(cfg)) return offlineDiagnose(viText, userDraft);
        try {
            return callJson(cfg, cfg.get("step2_model"),
                    "Strict D2R tutor using MQM. Compare learner's English draft with Vietnamese source. Return JSON: {errors: [{span_error, category, severity, hint_to_fix}], encouragement}. NEVER give full answer.",
                    "Vietnamese source:\n" + viText + "\n\nLearner Draft:\n" + userDraft);
        } catch (Exception ex) {
            return offlineDiagnose(viText, userDraft);
        }
    }

    private Map<String, Object> offlineDiagnose(String viText, String draft) {
        List<Map<String, String>> errors = new ArrayList<>();
        int dw = draft.trim().isEmpty() ? 0 : draft.trim().split("\\s+").length;
        int vw = viText.trim().isEmpty() ? 0 : viText.trim().split("\\s+").length;
        if (dw < Math.max(5, (int) (vw * 0.35))) {
            errors.add(Map.of(
                    "span_error", "Độ dài bản nháp (" + dw + " từ)",
                    "category", "Accuracy",
                    "severity", "Major",
                    "hint_to_fix", "Bản dịch đang ngắn hơn bản gốc. Hãy rà xem có ý phụ nào bị bỏ sót không?"
            ));
        }
        if (errors.isEmpty()) {
            errors.add(Map.of(
                    "span_error", "Rà soát mạo từ & thì động từ",
                    "category", "Fluency/Style",
                    "severity", "Minor",
                    "hint_to_fix", "Hãy kiểm tra mạo từ (a/an/the), giới từ và sự thống nhất thì trước khi nộp Lượt 2."
            ));
        }
        return Map.of("errors", errors, "encouragement", "Bạn đã hoàn thành nháp Lượt 1 (chế độ Offline). Hãy tự sửa rồi nộp Lượt 2 nhé!");
    }

    public Map<String, Object> evaluateRound2(String viText, String userRevision, List<Map<String, Object>> vocabHints, Map<String, String> cfg) {
        if (!hasKey(cfg)) return offlineRound2(userRevision, vocabHints);
        try {
            return callJson(cfg, cfg.get("step2_model"),
                    "D2R evaluator for Round 2. Return JSON: {remaining_errors: [{span_error, category, severity, hint_to_fix}], score: {accuracy_score, fluency_score, major_count, minor_count, summary}, native_polish, reference_translation, anki_cards: [{front_vi, back_en, pos, note}]}.",
                    "Vietnamese source:\n" + viText + "\n\nRevised English:\n" + userRevision);
        } catch (Exception ex) {
            return offlineRound2(userRevision, vocabHints);
        }
    }

    private Map<String, Object> offlineRound2(String userRevision, List<Map<String, Object>> vocabHints) {
        int wc = userRevision.trim().isEmpty() ? 0 : userRevision.trim().split("\\s+").length;
        String polished = userRevision.trim()
                .replaceAll("(?i)\\bvery tired\\b", "completely drained")
                .replaceAll("(?i)\\bcrowded road\\b", "heavy main-road traffic")
                .replaceAll("(?i)\\bsurf social media\\b", "scroll through social media");
        List<Map<String, String>> cards = new ArrayList<>();
        if (vocabHints != null) {
            for (int i = 0; i < Math.min(3, vocabHints.size()); i++) {
                Map<String, Object> h = vocabHints.get(i);
                cards.add(Map.of(
                        "front_vi", String.valueOf(h.getOrDefault("vi_phrase", "")),
                        "back_en", String.valueOf(h.getOrDefault("en_suggestion", "")),
                        "pos", String.valueOf(h.getOrDefault("pos", "")),
                        "note", String.valueOf(h.getOrDefault("collocation_note", ""))
                ));
            }
        }
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("remaining_errors", List.of());
        out.put("score", Map.of(
                "accuracy_score", wc >= 10 ? 88 : 76,
                "fluency_score", wc >= 10 ? 85 : 74,
                "major_count", 0,
                "minor_count", wc >= 10 ? 0 : 1,
                "summary", "Hoàn thành chu trình D2R (chế độ Offline)! Hãy đối chiếu bản trau chuốt bên dưới."
        ));
        out.put("native_polish", polished);
        out.put("reference_translation", "[Chế độ Offline] Hãy cấu hình API Key trong Cài đặt để nhận bản dịch mẫu AI cho từng câu.");
        out.put("anki_cards", cards);
        return out;
    }

    public Map<String, Object> translateText(String text, String srcLang, String tgtLang, String tone, Map<String, String> cfg) {
        if (!hasKey(cfg)) {
            return Map.of(
                    "source_lang", srcLang, "target_lang", tgtLang, "tone", tone,
                    "translated_text", "[Chế độ Offline] Vui lòng nhập API Key trong Cài đặt để dịch: " + text,
                    "nuance_note", "Chưa cấu hình API Key.",
                    "key_vocab", List.of(), "offline", true
            );
        }
        try {
            Map<String, Object> res = callJson(cfg, cfg.get("step1_model"),
                    "Translate from " + srcLang + " to " + tgtLang + " in tone '" + tone + "'. Return JSON: {translated_text, nuance_note, key_vocab: [{term, ipa, pos, meaning_vi, example_en}]}.",
                    text);
            res.put("source_lang", srcLang);
            res.put("target_lang", tgtLang);
            res.put("tone", tone);
            res.put("offline", false);
            return res;
        } catch (Exception ex) {
            return Map.of(
                    "source_lang", srcLang, "target_lang", tgtLang, "tone", tone,
                    "translated_text", "[Tạm thời không gọi được AI]",
                    "nuance_note", "Vui lòng thử lại sau.",
                    "key_vocab", List.of(), "offline", true
            );
        }
    }

    public Map<String, Object> explainVocab(String term, String sentence, String viContext, Map<String, String> cfg) {
        if (!hasKey(cfg)) {
            return Map.of("meaning_vi", "Chưa có API Key để tra nghĩa tự động", "pos", "", "note", "Thêm API Key ở mục Cài đặt.", "example_en", sentence, "offline", true);
        }
        try {
            Map<String, Object> res = callJson(cfg, cfg.get("step1_model"),
                    "Explain English term in context for a Vietnamese learner. Return JSON: {meaning_vi, pos, note}.",
                    "Term: " + term + "\nSentence: " + sentence + "\nVietnamese context: " + viContext);
            res.put("example_en", sentence);
            res.put("offline", false);
            return res;
        } catch (Exception ex) {
            return Map.of("meaning_vi", term, "pos", "", "note", "Chưa giải thích được lúc này.", "example_en", sentence, "offline", true);
        }
    }

    public Map<String, Object> groupFlashcardsByTopic(List<Map<String, Object>> items, Map<String, String> cfg) {
        if (!hasKey(cfg)) {
            List<Map<String, Object>> cards = new ArrayList<>();
            for (Map<String, Object> it : items) {
                cards.add(Map.of(
                        "source_card_id", it.get("id"),
                        "word_en", String.valueOf(it.getOrDefault("back_en", "")),
                        "meaning_vi", String.valueOf(it.getOrDefault("front_vi", "")),
                        "example_en", String.valueOf(it.getOrDefault("revised_sentence", "")),
                        "grammar_note", String.valueOf(it.getOrDefault("note", "")),
                        "lesson_title", String.valueOf(it.getOrDefault("lesson_title", ""))
                ));
            }
            return Map.of("decks", List.of(Map.of(
                    "topic", "Từ vựng tổng hợp",
                    "description", "Bộ thẻ gom từ kho ôn tập cá nhân.",
                    "cards", cards
            )));
        }
        try {
            return callJson(cfg, cfg.get("step1_model"),
                    "Organize flashcards into topic decks. Return JSON: {decks: [{topic, description, cards: [{source_card_id, word_en, meaning_vi, example_en, grammar_note}]}]}.",
                    mapper.writeValueAsString(items));
        } catch (Exception ex) {
            return groupFlashcardsByTopic(items, Map.of());
        }
    }

    public Map<String, Object> speakingReply(String topic, String level, String userMsg, List<Map<String, Object>> history, Map<String, String> cfg) {
        if (!hasKey(cfg)) {
            return Map.of(
                    "reply_en", "That sounds really interesting! Could you tell me a little more about how you feel about " + topic + "?",
                    "vi_hint", "Bạn có thể kể thêm chi tiết hoặc lý do vì sao bạn nghĩ như vậy.",
                    "offline", true
            );
        }
        try {
            Map<String, Object> res = callJson(cfg, cfg.get("step1_model"),
                    "Friendly English speaking partner. Topic: " + topic + ", Level: " + level + ". Reply naturally in 1-2 short sentences and give a short Vietnamese cue. Return JSON: {reply_en, vi_hint}.",
                    "Conversation:\n" + mapper.writeValueAsString(history) + "\nUser: " + userMsg);
            res.put("offline", false);
            return res;
        } catch (Exception ex) {
            return speakingReply(topic, level, userMsg, history, Map.of());
        }
    }

    public Map<String, Object> speakingEval(String topic, String level, List<String> recentTurns, Map<String, String> cfg) {
        if (!hasKey(cfg)) {
            List<Map<String, String>> fb = new ArrayList<>();
            for (String t : recentTurns) {
                fb.add(Map.of("user_said", t, "better_version", t, "tip_vi", "Giữ nhịp nói tự nhiên (chế độ Offline)."));
            }
            return Map.of(
                    "grammar_score", 82, "vocab_score", 80, "fluency_score", 81,
                    "summary_vi", "Bạn phản hồi tốt qua " + recentTurns.size() + " lượt nói (chế độ Offline).",
                    "sentence_feedback", fb,
                    "key_phrases", List.of(Map.of("phrase_en", "take it easy", "meaning_vi", "thoải mái, đừng căng thẳng", "example_en", "Take it easy and enjoy the weekend."))
            );
        }
        try {
            return callJson(cfg, cfg.get("step2_model"),
                    "Evaluate English speaking batch. Topic: " + topic + ", Level: " + level + ". Return JSON: {grammar_score, vocab_score, fluency_score, summary_vi, sentence_feedback: [{user_said, better_version, tip_vi}], key_phrases: [{phrase_en, meaning_vi, example_en}]}.",
                    mapper.writeValueAsString(recentTurns));
        } catch (Exception ex) {
            return speakingEval(topic, level, recentTurns, Map.of());
        }
    }

    public Map<String, Object> analyzeErrorPatterns(List<Map<String, Object>> errors, Map<String, String> cfg) {
        if (errors.isEmpty()) {
            return Map.of("summary_vi", "Chưa có dữ liệu lỗi để phân cụm.", "patterns", List.of(), "offline", true);
        }
        if (!hasKey(cfg)) {
            return Map.of(
                    "summary_vi", "Phát hiện " + errors.size() + " lỗi đã ghi nhận (chế độ Offline). Ưu tiên luyện collocation và mạo từ.",
                    "patterns", List.of(Map.of(
                            "id", "collocation_naturalness",
                            "title_vi", "Collocation & diễn đạt tự nhiên",
                            "category", "Fluency/Style",
                            "severity", "Minor",
                            "count", errors.size(),
                            "explanation_vi", "Thói quen dịch sát từng chữ tiếng Việt dễ tạo cụm chưa tự nhiên.",
                            "fix_rule_vi", "Ưu tiên học nguyên cụm động từ / danh từ đi liền nhau.",
                            "examples", errors.stream().map(e -> String.valueOf(e.getOrDefault("span_error", ""))).filter(s -> !s.isBlank()).limit(3).toList()
                    )),
                    "offline", true
            );
        }
        try {
            Map<String, Object> res = callJson(cfg, cfg.get("step2_model"),
                    "Cluster MQM errors into 3-5 fossilized patterns. Return JSON: {summary_vi, patterns: [{id, title_vi, category, severity, count, explanation_vi, fix_rule_vi, examples}]}.",
                    mapper.writeValueAsString(errors));
            res.put("offline", false);
            return res;
        } catch (Exception ex) {
            return analyzeErrorPatterns(errors, Map.of());
        }
    }

    public Map<String, Object> generateDrill(List<Map<String, Object>> patterns, int count, Map<String, String> cfg) {
        int n = Math.max(3, Math.min(5, count));
        if (!hasKey(cfg)) {
            List<String> bank = List.of(
                    "Sáng nay tôi cố tình dậy sớm hơn để đi bộ qua công viên yên tĩnh trước khi làm việc.",
                    "Thay vì cứ so sánh bản thân với người khác, tôi tập ghi nhận tiến bộ nhỏ mỗi tuần.",
                    "Dù lịch trình bận rộn, anh ấy vẫn luôn dành thời gian ăn tối cùng gia đình.",
                    "Một cuộc trò chuyện thẳng thắn giúp tôi nhận ra mình đã tự tạo quá nhiều áp lực.",
                    "Khi mới chuyển đến thành phố lớn, tôi mất ba tháng để quen nhịp sống nhanh."
            );
            String target = patterns.isEmpty() ? "Collocation tự nhiên" : String.valueOf(patterns.get(0).getOrDefault("title_vi", "Lỗi thường gặp"));
            List<Map<String, Object>> items = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                items.add(Map.of("id", i + 1, "vi_sentence", bank.get(i % bank.size()), "target_pattern", target, "hint_vi", "Chú ý thì động từ, giới từ và mạo từ."));
            }
            return Map.of("focus_patterns", List.of(target), "items", items, "offline", true);
        }
        try {
            Map<String, Object> res = callJson(cfg, cfg.get("step1_model"),
                    "Generate " + n + " short Vietnamese sentences (15-30 words) targeting the given error patterns. Return JSON: {focus_patterns, items: [{id, vi_sentence, target_pattern, hint_vi}]}.",
                    mapper.writeValueAsString(patterns));
            res.put("offline", false);
            return res;
        } catch (Exception ex) {
            return generateDrill(patterns, n, Map.of());
        }
    }

    public Map<String, Object> gradeDrill(List<Map<String, Object>> items, Map<String, String> cfg) {
        if (!hasKey(cfg)) {
            List<Map<String, Object>> results = new ArrayList<>();
            int sum = 0;
            for (Map<String, Object> it : items) {
                String ut = String.valueOf(it.getOrDefault("user_translation", "")).trim();
                int score = ut.split("\\s+").length >= 6 ? 84 : 62;
                sum += score;
                results.add(Map.of(
                        "vi_sentence", String.valueOf(it.getOrDefault("vi_sentence", "")),
                        "user_translation", ut,
                        "passed", score >= 75,
                        "score", score,
                        "better_version", ut,
                        "feedback_vi", score >= 75 ? "Đạt yêu cầu (chế độ Offline)." : "Câu dịch còn hơi ngắn, hãy bổ sung đủ ý."
                ));
            }
            int overall = items.isEmpty() ? 0 : Math.round((float) sum / items.size());
            return Map.of("overall_score", overall, "summary_vi", "Bạn đạt " + overall + "/100 điểm Drill (chế độ Offline).", "results", results, "offline", true);
        }
        try {
            Map<String, Object> res = callJson(cfg, cfg.get("step2_model"),
                    "Grade learner translations for targeted drill. Return JSON: {overall_score, summary_vi, results: [{vi_sentence, user_translation, passed, score, better_version, feedback_vi}]}.",
                    mapper.writeValueAsString(items));
            res.put("offline", false);
            return res;
        } catch (Exception ex) {
            return gradeDrill(items, Map.of());
        }
    }

    public Map<String, Object> evaluateRetranslation(String sourceVi, String newTr, String oldTr, String oldPolish, Map<String, String> cfg) {
        if (!hasKey(cfg)) {
            boolean improved = newTr.trim().split("\\s+").length >= Math.max(4, (int) (sourceVi.trim().split("\\s+").length * 0.4));
            return Map.of(
                    "accuracy_score", improved ? 86 : 62,
                    "fluency_score", improved ? 84 : 60,
                    "improved", improved,
                    "fixed_old_errors_vi", improved ? "Bạn đã diễn đạt tốt mà không cần gợi ý (chế độ Offline)." : "Bản dịch lại còn hơi ngắn.",
                    "remaining_feedback_vi", "Đối chiếu diff với bản cũ và Native Polish để khóa lại collocation.",
                    "native_polish", oldPolish.isBlank() ? newTr : oldPolish,
                    "offline", true
            );
        }
        try {
            Map<String, Object> res = callJson(cfg, cfg.get("step2_model"),
                    "Evaluate spaced re-translation without hints. Return JSON: {accuracy_score, fluency_score, improved, fixed_old_errors_vi, remaining_feedback_vi, native_polish}.",
                    mapper.writeValueAsString(Map.of("source_vi", sourceVi, "old_translation", oldTr, "old_native_polish", oldPolish, "new_translation", newTr)));
            res.put("offline", false);
            return res;
        } catch (Exception ex) {
            return evaluateRetranslation(sourceVi, newTr, oldTr, oldPolish, Map.of());
        }
    }
}
