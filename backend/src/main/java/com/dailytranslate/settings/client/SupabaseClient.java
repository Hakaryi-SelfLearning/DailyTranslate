package com.dailytranslate.settings.client;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * Non-fatal Supabase REST sync service.
 * Always skips ephemeral browser guests (user_id starting with "guest_").
 */
@Component
public class SupabaseClient {
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .build();

    public SupabaseClient(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    private boolean isGuest(String userId) {
        return userId != null && userId.startsWith("guest_");
    }

    private String cleanUrl(String url) {
        return url == null ? "" : url.trim().replaceAll("/+$", "");
    }

    private HttpRequest.Builder baseHeaders(HttpRequest.Builder b, String key) {
        b.header("apikey", key.trim());
        b.header("Content-Type", "application/json");
        if (!key.trim().startsWith("sb_")) {
            b.header("Authorization", "Bearer " + key.trim());
        }
        return b;
    }

    private String sha256Short(String raw) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(md.digest(raw.getBytes(StandardCharsets.UTF_8))).substring(0, 24);
        } catch (Exception ex) {
            return Integer.toHexString(raw.hashCode());
        }
    }

    public String slugifyTopic(String topic) {
        String s = Normalizer.normalize(topic.toLowerCase(Locale.ROOT).replace("đ", "d"), Normalizer.Form.NFD);
        s = s.replaceAll("\\p{M}", "").replaceAll("[^a-z0-9]+", "-").replaceAll("^-+|-+$", "");
        return "topic-" + (s.isEmpty() ? "general" : s);
    }

    public Map<String, Object> testConnection(String supabaseUrl, String supabaseKey) {
        String url = cleanUrl(supabaseUrl);
        String key = supabaseKey == null ? "" : supabaseKey.trim();
        if (url.isEmpty() || key.isEmpty()) {
            return Map.of("connected", false, "error", "Chưa cấu hình Supabase URL hoặc API Key.");
        }
        try {
            HttpRequest req = baseHeaders(
                    HttpRequest.newBuilder(URI.create(url + "/rest/v1/dt_decks?select=id&limit=1"))
                            .timeout(Duration.ofSeconds(10)), key)
                    .GET().build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() == 200) return Map.of("connected", true);
            if (resp.statusCode() == 401 || resp.statusCode() == 403) {
                return Map.of("connected", false, "error", "Supabase Key không hợp lệ hoặc thiếu quyền (RLS).");
            }
            if (resp.statusCode() == 404 || resp.body().contains("dt_decks")) {
                return Map.of("connected", false, "error", "Đã kết nối nhưng chưa tạo bảng dt_decks / dt_cards.");
            }
            return Map.of("connected", false, "error", "Supabase trả về HTTP " + resp.statusCode());
        } catch (Exception ex) {
            return Map.of("connected", false, "error", "Không thể kết nối Supabase.");
        }
    }

    public Map<String, Integer> pushDecks(String supabaseUrl, String supabaseKey, List<Map<String, Object>> decks) {
        String url = cleanUrl(supabaseUrl);
        String key = supabaseKey == null ? "" : supabaseKey.trim();
        if (url.isEmpty() || key.isEmpty()) {
            throw new IllegalArgumentException("Chưa cấu hình Supabase URL hoặc API Key.");
        }
        String now = Instant.now().toString();
        List<Map<String, Object>> deckRows = new ArrayList<>();
        List<Map<String, Object>> cardRows = new ArrayList<>();
        for (Map<String, Object> deck : decks) {
            String topic = String.valueOf(deck.getOrDefault("topic", "Từ vựng tổng hợp"));
            String deckId = slugifyTopic(topic);
            @SuppressWarnings("unchecked")
            List<Map<String, Object>> cards = (List<Map<String, Object>>) deck.getOrDefault("cards", List.of());
            deckRows.add(Map.of(
                    "id", deckId,
                    "title", topic,
                    "description", String.valueOf(deck.getOrDefault("description", "")),
                    "card_count", cards.size(),
                    "updated_at", now
            ));
            for (Map<String, Object> c : cards) {
                String wordEn = String.valueOf(c.getOrDefault("word_en", "")).trim();
                if (wordEn.isEmpty()) continue;
                String cardId = "card-" + sha256Short(deckId + "|" + wordEn.toLowerCase(Locale.ROOT)).substring(0, 16);
                cardRows.add(Map.of(
                        "id", cardId,
                        "deck_id", deckId,
                        "word_en", wordEn,
                        "meaning_vi", String.valueOf(c.getOrDefault("meaning_vi", "")),
                        "example_en", String.valueOf(c.getOrDefault("example_en", "")),
                        "grammar_note", String.valueOf(c.getOrDefault("grammar_note", "")),
                        "lesson_title", String.valueOf(c.getOrDefault("lesson_title", "")),
                        "created_at", now
                ));
            }
        }
        try {
            if (!deckRows.isEmpty()) {
                postUpsert(url + "/rest/v1/dt_decks", key, deckRows);
            }
            if (!cardRows.isEmpty()) {
                postUpsert(url + "/rest/v1/dt_cards", key, cardRows);
            }
            return Map.of("decks_synced", deckRows.size(), "cards_synced", cardRows.size());
        } catch (Exception ex) {
            throw new RuntimeException("Lỗi đồng bộ Supabase: " + ex.getMessage());
        }
    }

    public boolean upsertStudyLog(String supaUrl, String supaKey, String userId, String studyDate, int count, String updatedAt) {
        if (isGuest(userId)) return false;
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank()) return false;
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        try {
            postUpsert(url + "/rest/v1/dt_study_logs?on_conflict=user_id,study_date", supaKey, List.of(Map.of(
                    "user_id", scope, "study_date", studyDate, "actions_count", count, "updated_at", updatedAt
            )));
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    public boolean upsertFlashcard(String supaUrl, String supaKey, String userId, String lessonTitle,
                                   String frontVi, String backEn, String pos, String note, boolean ankiSynced, String createdAt) {
        if (isGuest(userId)) return false;
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank()) return false;
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        String id = sha256Short(scope + "|" + backEn.trim().toLowerCase(Locale.ROOT));
        try {
            postUpsert(url + "/rest/v1/dt_flashcards", supaKey, List.of(Map.of(
                    "id", id, "user_id", scope, "lesson_title", lessonTitle,
                    "front_vi", frontVi, "back_en", backEn, "pos", pos,
                    "note", note, "anki_synced", ankiSynced, "created_at", createdAt
            )));
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    public boolean deleteFlashcard(String supaUrl, String supaKey, String userId, String backEn) {
        if (isGuest(userId)) return false;
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank() || backEn == null || backEn.isBlank()) return false;
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        String id = sha256Short(scope + "|" + backEn.trim().toLowerCase(Locale.ROOT));
        return deleteReq(url + "/rest/v1/dt_flashcards?id=eq." + enc(id) + "&user_id=eq." + enc(scope), supaKey);
    }

    public boolean deleteAllFlashcards(String supaUrl, String supaKey, String userId) {
        if (isGuest(userId)) return false;
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank()) return false;
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        return deleteReq(url + "/rest/v1/dt_flashcards?user_id=eq." + enc(scope), supaKey);
    }

    public boolean upsertAttempt(String supaUrl, String supaKey, String userId, String lessonTitle,
                                 int round, String userTranslation, String mqmJson, String scoreJson,
                                 String nativePolish, String refTranslation, String targetSent, String createdAt) {
        if (isGuest(userId)) return false;
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank()) return false;
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        String id = sha256Short(scope + "|" + lessonTitle.trim().toLowerCase(Locale.ROOT) + "|" + round + "|" + targetSent.trim() + "|" + createdAt);
        try {
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("id", id);
            row.put("user_id", scope);
            row.put("lesson_title", lessonTitle);
            row.put("round", round);
            row.put("user_translation", userTranslation);
            row.put("mqm_errors_json", mqmJson);
            row.put("score_summary_json", scoreJson);
            row.put("native_polish", nativePolish);
            row.put("reference_translation", refTranslation);
            row.put("target_sentence", targetSent);
            row.put("created_at", createdAt);
            postUpsert(url + "/rest/v1/dt_attempts", supaKey, List.of(row));
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    public boolean upsertSpeakingSession(String supaUrl, String supaKey, String userId, Map<String, Object> row) {
        if (isGuest(userId)) return false;
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank()) return false;
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        try {
            Map<String, Object> payload = new LinkedHashMap<>(row);
            payload.put("user_id", scope);
            postUpsert(url + "/rest/v1/dt_speaking_sessions", supaKey, List.of(payload));
            return true;
        } catch (Exception ex) {
            return false;
        }
    }

    public boolean deleteSpeakingSession(String supaUrl, String supaKey, String userId, String sessionId) {
        if (isGuest(userId)) return false;
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank()) return false;
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        return deleteReq(url + "/rest/v1/dt_speaking_sessions?id=eq." + enc(sessionId) + "&user_id=eq." + enc(scope), supaKey);
    }

    public List<Map<String, Object>> fetchStudyLogs(String supaUrl, String supaKey, String userId) {
        return fetchList(supaUrl, supaKey, "dt_study_logs", userId, "study_date,actions_count,updated_at", null);
    }

    public List<Map<String, Object>> fetchAttempts(String supaUrl, String supaKey, String userId) {
        return fetchList(
                supaUrl, supaKey, "dt_attempts", userId,
                "id,lesson_title,round,user_translation,mqm_errors_json,score_summary_json,native_polish,reference_translation,target_sentence,created_at",
                "created_at.asc"
        );
    }

    public List<Map<String, Object>> fetchFlashcards(String supaUrl, String supaKey, String userId) {
        return fetchList(
                supaUrl, supaKey, "dt_flashcards", userId,
                "id,lesson_title,front_vi,back_en,pos,note,anki_synced,created_at",
                "created_at.asc"
        );
    }

    public List<Map<String, Object>> fetchSpeakingSessions(String supaUrl, String supaKey, String userId) {
        return fetchList(
                supaUrl, supaKey, "dt_speaking_sessions", userId,
                "id,topic,level,eval_interval,turns_count,messages_json,evaluations_json,created_at,updated_at",
                "updated_at.desc"
        );
    }

    public List<Map<String, Object>> fetchList(String supaUrl, String supaKey, String table, String userId, String select, String order) {
        if (isGuest(userId)) return List.of();
        String url = cleanUrl(supaUrl);
        if (url.isEmpty() || supaKey == null || supaKey.isBlank()) return List.of();
        String scope = (userId == null || userId.isEmpty()) ? "guest" : userId;
        try {
            String endpoint = url + "/rest/v1/" + table + "?select=" + enc(select) + "&user_id=eq." + enc(scope)
                    + (order != null ? "&order=" + enc(order) : "");
            HttpRequest req = baseHeaders(HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(6)), supaKey)
                    .GET().build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return List.of();
            JsonNode arr = mapper.readTree(resp.body());
            if (!arr.isArray()) return List.of();
            List<Map<String, Object>> out = new ArrayList<>();
            for (JsonNode n : arr) {
                @SuppressWarnings("unchecked")
                Map<String, Object> m = mapper.convertValue(n, Map.class);
                out.add(m);
            }
            return out;
        } catch (Exception ex) {
            return List.of();
        }
    }

    private void postUpsert(String endpoint, String key, List<Map<String, Object>> rows) throws Exception {
        String body = mapper.writeValueAsString(rows);
        HttpRequest req = baseHeaders(
                HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(12)), key)
                .header("Prefer", "resolution=merge-duplicates,return=minimal")
                .POST(HttpRequest.BodyPublishers.ofString(body))
                .build();
        HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
        if (resp.statusCode() >= 400) {
            throw new RuntimeException("HTTP " + resp.statusCode());
        }
    }

    private boolean deleteReq(String endpoint, String key) {
        try {
            HttpRequest req = baseHeaders(
                    HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(6)), key)
                    .DELETE().build();
            HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
            return resp.statusCode() < 400;
        } catch (Exception ex) {
            return false;
        }
    }

    private String enc(String val) {
        return URLEncoder.encode(val, StandardCharsets.UTF_8);
    }
}
