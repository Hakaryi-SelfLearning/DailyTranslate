package com.dailytranslate.controller;

import com.dailytranslate.config.ApiException;
import com.dailytranslate.config.DbHelper;
import com.dailytranslate.security.RequestContext;
import com.dailytranslate.service.*;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.*;

@RestController
public class FlashcardController {
    private final JdbcTemplate jdbc;
    private final SettingsService settingsService;
    private final AnkiService ankiService;
    private final SupabaseService supabaseService;
    private final LlmService llmService;

    public FlashcardController(JdbcTemplate jdbc, SettingsService settingsService, AnkiService ankiService, SupabaseService supabaseService, LlmService llmService) {
        this.jdbc = jdbc;
        this.settingsService = settingsService;
        this.ankiService = ankiService;
        this.supabaseService = supabaseService;
        this.llmService = llmService;
    }

    @GetMapping("/api/flashcards")
    public List<Map<String, Object>> listFlashcards() {
        String uid = RequestContext.getUserId();
        return jdbc.queryForList(
                """
                SELECT f.*, a.title AS lesson_title
                FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id
                WHERE a.user_id = ? ORDER BY f.id DESC
                """, uid
        ).stream().map(r -> Map.<String, Object>of(
                "id", r.get("id"),
                "lesson_id", r.get("lesson_id"),
                "lesson_title", String.valueOf(r.getOrDefault("lesson_title", "")),
                "front_vi", String.valueOf(r.getOrDefault("front_vi", "")),
                "back_en", String.valueOf(r.getOrDefault("back_en", "")),
                "pos", String.valueOf(r.getOrDefault("pos", "")),
                "note", String.valueOf(r.getOrDefault("note", "")),
                "anki_synced", ((Number) r.get("anki_synced")).intValue() != 0,
                "created_at", String.valueOf(r.getOrDefault("created_at", ""))
        )).toList();
    }

    @PostMapping("/api/flashcards")
    public Map<String, Object> createFlashcard(@RequestBody Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        String frontVi = String.valueOf(body.getOrDefault("front_vi", "")).trim();
        String backEn = String.valueOf(body.getOrDefault("back_en", "")).trim();
        String pos = String.valueOf(body.getOrDefault("pos", "")).trim();
        String note = String.valueOf(body.getOrDefault("note", "")).trim();
        if (frontVi.isEmpty() || backEn.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập đầy đủ từ vựng và nghĩa.");
        }
        int targetLessonId;
        String lessonTitle = "Từ vựng Dịch Nhanh (Anh ↔ Việt)";
        if (body.get("lesson_id") instanceof Number n) {
            List<Map<String, Object>> rows = jdbc.queryForList("SELECT l.id, a.title FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?", n.intValue(), uid);
            if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
            targetLessonId = n.intValue();
            lessonTitle = String.valueOf(rows.get(0).get("title"));
        } else {
            targetLessonId = getOrCreateQuickTranslateLesson(uid);
        }

        List<Map<String, Object>> existing = jdbc.queryForList(
                "SELECT f.* FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE LOWER(TRIM(f.back_en)) = LOWER(?) AND a.user_id = ? LIMIT 1",
                backEn, uid
        );
        if (!existing.isEmpty()) {
            Map<String, Object> e = existing.get(0);
            return Map.of("id", e.get("id"), "lesson_id", e.get("lesson_id"), "front_vi", e.get("front_vi"), "back_en", e.get("back_en"),
                    "pos", String.valueOf(e.getOrDefault("pos", "")), "note", String.valueOf(e.getOrDefault("note", "")),
                    "anki_synced", ((Number) e.get("anki_synced")).intValue() != 0, "created_at", e.get("created_at"), "already_exists", true);
        }
        String now = Instant.now().toString();
        int id = DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)",
                uid, targetLessonId, frontVi, backEn, pos, note, now
        );
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseService.upsertFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, lessonTitle, frontVi, backEn, pos, note, false, now);
        return Map.of("id", id, "lesson_id", targetLessonId, "front_vi", frontVi, "back_en", backEn, "pos", pos, "note", note, "anki_synced", false, "created_at", now, "already_exists", false);
    }

    @DeleteMapping("/api/flashcards")
    public Map<String, Integer> deleteAllFlashcards() {
        String uid = RequestContext.getUserId();
        int count = jdbc.update("DELETE FROM flashcards WHERE lesson_id IN (SELECT l.id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?)", uid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseService.deleteAllFlashcards(cfg.get("supabase_url"), cfg.get("supabase_key"), uid);
        return Map.of("deleted_count", count);
    }

    @DeleteMapping("/api/flashcards/{cardId}")
    public Map<String, Boolean> deleteFlashcard(@PathVariable int cardId) {
        String uid = RequestContext.getUserId();
        List<String> terms = jdbc.queryForList("SELECT f.back_en FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE f.id = ? AND a.user_id = ?", String.class, cardId, uid);
        jdbc.update("DELETE FROM flashcards WHERE id = ? AND lesson_id IN (SELECT l.id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?)", cardId, uid);
        if (!terms.isEmpty()) {
            Map<String, String> cfg = settingsService.getSettings(uid);
            supabaseService.deleteFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, terms.get(0));
        }
        return Map.of("deleted", true);
    }

    @GetMapping("/api/anki/status")
    public Map<String, Object> ankiStatus() {
        Map<String, String> cfg = settingsService.getSettings(RequestContext.getUserId());
        return ankiService.checkConnection(cfg.getOrDefault("anki_url", "http://127.0.0.1:8765"));
    }

    @PostMapping("/api/anki/sync")
    public Map<String, Object> ankiSync(@RequestBody(required = false) Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT f.* FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE f.anki_synced = 0 AND a.user_id = ?", uid
        );
        try {
            Map<String, Object> res = ankiService.syncCards(rows, cfg.getOrDefault("anki_deck", "DailyTranslate::FSRS"), cfg.getOrDefault("anki_url", "http://127.0.0.1:8765"));
            @SuppressWarnings("unchecked")
            List<Integer> syncedIds = (List<Integer>) res.getOrDefault("synced_ids", List.of());
            for (Integer id : syncedIds) {
                jdbc.update("UPDATE flashcards SET anki_synced = 1 WHERE id = ?", id);
            }
            return res;
        } catch (RuntimeException ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, ex.getMessage());
        }
    }

    @GetMapping("/api/supabase/status")
    public Map<String, Object> supabaseStatus() {
        Map<String, String> cfg = settingsService.getSettings(RequestContext.getUserId());
        return supabaseService.testConnection(cfg.getOrDefault("supabase_url", ""), cfg.getOrDefault("supabase_key", ""));
    }

    @PostMapping("/api/flashcards/sync-supabase")
    @SuppressWarnings("unchecked")
    public Map<String, Object> syncSupabase(@RequestBody(required = false) Map<String, Object> body) {
        String uid = RequestContext.getUserId();
        Map<String, String> cfg = settingsService.getSettings(uid);
        boolean hasOwn = settingsService.hasPersonalSupabase(uid);
        List<Map<String, Object>> rows = jdbc.queryForList(
                "SELECT f.*, a.title AS lesson_title FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ? ORDER BY f.id DESC", uid
        );
        if (rows.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Chưa có thẻ nào trong kho ôn tập.");
        Map<String, Object> grouped = llmService.groupFlashcardsByTopic(rows, cfg);
        List<Map<String, Object>> decks = (List<Map<String, Object>>) grouped.getOrDefault("decks", List.of());
        String supaUrl = cfg.getOrDefault("supabase_url", "").trim();
        String supaKey = cfg.getOrDefault("supabase_key", "").trim();
        boolean allowPush = !supaUrl.isEmpty() && !supaKey.isEmpty() && (uid.isEmpty() || "local-admin".equals(uid) || hasOwn);
        boolean synced = false;
        String msg = "Đã gom " + rows.size() + " thẻ thành " + decks.size() + " chủ đề!";
        if (allowPush) {
            Map<String, Integer> pushRes = supabaseService.pushDecks(supaUrl, supaKey, decks);
            synced = true;
            for (Map<String, Object> r : rows) {
                jdbc.update("DELETE FROM flashcards WHERE id = ?", r.get("id"));
                supabaseService.deleteFlashcard(supaUrl, supaKey, uid, String.valueOf(r.get("back_en")));
            }
            msg = "Đã đồng bộ " + pushRes.get("cards_synced") + " thẻ lên Supabase!";
        } else {
            msg += " (Tài khoản của bạn chưa cấu hình Supabase cá nhân nên chỉ xem trước trên web.)";
        }
        return Map.of("decks", decks, "decks_count", decks.size(), "cards_count", rows.size(), "supabase_synced", synced, "message", msg);
    }

    @GetMapping("/api/known-vocab")
    public List<Map<String, Object>> listKnownVocab() {
        return jdbc.queryForList("SELECT id, term_en, vi_phrase, created_at FROM known_vocab WHERE user_id = ? ORDER BY id DESC", RequestContext.getUserId());
    }

    @PostMapping("/api/known-vocab")
    public Map<String, Object> addKnownVocab(@RequestBody Map<String, String> body) {
        String uid = RequestContext.getUserId();
        String term = body.getOrDefault("term_en", "").trim().toLowerCase(Locale.ROOT);
        if (term.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng cung cấp từ/cụm tiếng Anh.");
        jdbc.update("INSERT OR IGNORE INTO known_vocab (user_id, term_en, vi_phrase, created_at) VALUES (?, ?, ?, ?)",
                uid, term, body.getOrDefault("vi_phrase", "").trim(), Instant.now().toString());
        return jdbc.queryForMap("SELECT id, term_en, vi_phrase, created_at FROM known_vocab WHERE user_id = ? AND term_en = ?", uid, term);
    }

    @DeleteMapping("/api/known-vocab/{vocabId}")
    public Map<String, Boolean> deleteKnownVocab(@PathVariable int vocabId) {
        int del = jdbc.update("DELETE FROM known_vocab WHERE id = ? AND user_id = ?", vocabId, RequestContext.getUserId());
        if (del == 0) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy từ đã biết.");
        return Map.of("deleted", true);
    }

    private int getOrCreateQuickTranslateLesson(String uid) {
        List<Integer> ids = jdbc.queryForList("SELECT l.id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.source_name = 'Dịch Nhanh' AND a.user_id = ? LIMIT 1", Integer.class, uid);
        if (!ids.isEmpty()) return ids.get(0);
        String now = Instant.now().toString();
        int artId = DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, created_at) VALUES (?, 'Từ vựng Dịch Nhanh (Anh ↔ Việt)', 'Dịch Nhanh', '', 'DailyTranslate', 'Kho từ vựng lưu từ trang Dịch Nhanh.', 0, ?)",
                uid, now
        );
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO lessons (article_id, topic_domain, topic_register, status, created_at) VALUES (?, 'Dịch Nhanh', 'casual', 'completed', ?)",
                artId, now
        );
    }
}
