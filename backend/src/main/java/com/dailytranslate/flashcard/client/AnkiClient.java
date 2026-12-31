package com.dailytranslate.flashcard.client;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.*;

@Component
public class AnkiClient {
    private final ObjectMapper mapper;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();

    public AnkiClient(ObjectMapper mapper) {
        this.mapper = mapper;
    }

    private List<String> candidateUrls(String ankiUrl) {
        Set<String> urls = new LinkedHashSet<>();
        String clean = ankiUrl == null ? "http://127.0.0.1:8765" : ankiUrl.trim();
        urls.add(clean);
        if (clean.contains("127.0.0.1")) urls.add(clean.replace("127.0.0.1", "host.docker.internal"));
        if (clean.contains("localhost")) urls.add(clean.replace("localhost", "host.docker.internal"));
        return new ArrayList<>(urls);
    }

    public Map<String, Object> checkConnection(String ankiUrl) {
        String lastErr = "";
        for (String url : candidateUrls(ankiUrl)) {
            try {
                HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                        .timeout(Duration.ofSeconds(3))
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString("{\"action\":\"version\",\"version\":6}"))
                        .build();
                HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
                JsonNode data = mapper.readTree(resp.body());
                if (data.has("error") && !data.get("error").isNull()) {
                    lastErr = data.get("error").asText();
                    continue;
                }
                return Map.of("connected", true, "version", data.path("result").asInt(6), "resolved_url", url);
            } catch (Exception ex) {
                lastErr = ex.getMessage() == null ? "unreachable" : ex.getMessage();
            }
        }
        return Map.of("connected", false, "error", lastErr);
    }

    public Map<String, Object> syncCards(List<Map<String, Object>> cards, String deckName, String ankiUrl) {
        if (cards.isEmpty()) {
            return Map.of("synced_count", 0, "duplicate_count", 0, "synced_ids", List.of(), "message", "Không có thẻ mới cần đồng bộ.");
        }
        Map<String, Object> status = checkConnection(ankiUrl);
        if (!Boolean.TRUE.equals(status.get("connected"))) {
            throw new RuntimeException("Không kết nối được tới AnkiConnect. Hãy mở Anki và cài tiện ích AnkiConnect.");
        }
        String resolvedUrl = String.valueOf(status.get("resolved_url"));
        try {
            postAnki(resolvedUrl, Map.of("action", "createDeck", "version", 6, "params", Map.of("deck", deckName)));
            List<Map<String, Object>> notes = new ArrayList<>();
            for (Map<String, Object> card : cards) {
                String backHtml = String.valueOf(card.getOrDefault("back_en", ""));
                String note = String.valueOf(card.getOrDefault("note", ""));
                if (!note.isBlank()) backHtml += "<br><br><i>Ghi chú: " + note + "</i>";
                notes.add(Map.of(
                        "deckName", deckName,
                        "modelName", "Basic",
                        "fields", Map.of("Front", String.valueOf(card.getOrDefault("front_vi", "")), "Back", backHtml),
                        "options", Map.of("allowDuplicate", false),
                        "tags", List.of("DailyTranslate", "L1-to-L2")
                ));
            }
            JsonNode canData = postAnki(resolvedUrl, Map.of("action", "canAddNotes", "version", 6, "params", Map.of("notes", notes)));
            JsonNode flags = canData.path("result");
            List<Map<String, Object>> newNotes = new ArrayList<>();
            List<Integer> syncedIds = new ArrayList<>();
            int dupCount = 0;
            for (int i = 0; i < notes.size(); i++) {
                boolean ok = !flags.isArray() || i >= flags.size() || flags.get(i).asBoolean(true);
                if (ok) {
                    newNotes.add(notes.get(i));
                    syncedIds.add(((Number) cards.get(i).get("id")).intValue());
                } else {
                    dupCount++;
                }
            }
            if (!newNotes.isEmpty()) {
                postAnki(resolvedUrl, Map.of("action", "addNotes", "version", 6, "params", Map.of("notes", newNotes)));
            }
            return Map.of(
                    "synced_count", syncedIds.size(),
                    "duplicate_count", dupCount,
                    "synced_ids", syncedIds,
                    "message", "Đã gửi " + syncedIds.size() + " thẻ mới vào Anki" + (dupCount > 0 ? " (bỏ qua " + dupCount + " thẻ trùng)." : "!")
            );
        } catch (Exception ex) {
            throw new RuntimeException("Lỗi khi đồng bộ AnkiConnect: " + ex.getMessage());
        }
    }

    private JsonNode postAnki(String url, Map<String, Object> body) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                .timeout(Duration.ofSeconds(10))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                .build();
        HttpResponse<String> resp = http.send(req, HttpResponse.BodyHandlers.ofString());
        return mapper.readTree(resp.body());
    }
}
