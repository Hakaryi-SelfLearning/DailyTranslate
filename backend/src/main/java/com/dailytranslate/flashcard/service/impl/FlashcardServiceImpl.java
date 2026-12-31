package com.dailytranslate.flashcard.service.impl;

import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.flashcard.client.AnkiClient;
import com.dailytranslate.flashcard.repository.FlashcardRepository;
import com.dailytranslate.flashcard.service.FlashcardService;
import com.dailytranslate.settings.client.LlmClient;
import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.service.CloudHydrationService;
import com.dailytranslate.settings.service.SettingsService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class FlashcardServiceImpl implements FlashcardService {
    private final FlashcardRepository flashcardRepository;
    private final SettingsService settingsService;
    private final AnkiClient ankiClient;
    private final SupabaseClient supabaseClient;
    private final LlmClient llmClient;
    private final CloudHydrationService cloudHydrationService;

    public FlashcardServiceImpl(
            FlashcardRepository flashcardRepository,
            SettingsService settingsService,
            AnkiClient ankiClient,
            SupabaseClient supabaseClient,
            LlmClient llmClient,
            CloudHydrationService cloudHydrationService
    ) {
        this.flashcardRepository = flashcardRepository;
        this.settingsService = settingsService;
        this.ankiClient = ankiClient;
        this.supabaseClient = supabaseClient;
        this.llmClient = llmClient;
        this.cloudHydrationService = cloudHydrationService;
    }

    @Override
    public List<Map<String, Object>> listFlashcards(String uid) {
        cloudHydrationService.hydrateFlashcards(uid);
        return flashcardRepository.findFlashcardsByUser(uid).stream().map(r -> Map.<String, Object>of(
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

    @Override
    public Map<String, Object> createFlashcard(String uid, Map<String, Object> body) {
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
            List<Map<String, Object>> rows = flashcardRepository.findLessonTitleByIdAndUser(n.intValue(), uid);
            if (rows.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học");
            targetLessonId = n.intValue();
            lessonTitle = String.valueOf(rows.get(0).get("title"));
        } else {
            targetLessonId = getOrCreateQuickTranslateLesson(uid);
        }

        List<Map<String, Object>> existing = flashcardRepository.findExistingFlashcardByBackEn(backEn, uid);
        if (!existing.isEmpty()) {
            Map<String, Object> e = existing.get(0);
            return Map.of(
                    "id", e.get("id"), "lesson_id", e.get("lesson_id"),
                    "front_vi", e.get("front_vi"), "back_en", e.get("back_en"),
                    "pos", String.valueOf(e.getOrDefault("pos", "")), "note", String.valueOf(e.getOrDefault("note", "")),
                    "anki_synced", ((Number) e.get("anki_synced")).intValue() != 0,
                    "created_at", e.get("created_at"), "already_exists", true
            );
        }
        String now = Instant.now().toString();
        int id = flashcardRepository.insertFlashcard(uid, targetLessonId, frontVi, backEn, pos, note, now);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseClient.upsertFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, lessonTitle, frontVi, backEn, pos, note, false, now);
        return Map.of(
                "id", id, "lesson_id", targetLessonId, "front_vi", frontVi, "back_en", backEn,
                "pos", pos, "note", note, "anki_synced", false, "created_at", now, "already_exists", false
        );
    }

    @Override
    public int deleteAllFlashcards(String uid) {
        int count = flashcardRepository.deleteAllFlashcardsByUser(uid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseClient.deleteAllFlashcards(cfg.get("supabase_url"), cfg.get("supabase_key"), uid);
        return count;
    }

    @Override
    public void deleteFlashcard(String uid, int cardId) {
        List<String> terms = flashcardRepository.findFlashcardBackEnByIdAndUser(cardId, uid);
        flashcardRepository.deleteFlashcardByIdAndUser(cardId, uid);
        if (!terms.isEmpty()) {
            Map<String, String> cfg = settingsService.getSettings(uid);
            supabaseClient.deleteFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, terms.get(0));
        }
    }

    @Override
    public Map<String, Object> ankiStatus(String uid) {
        Map<String, String> cfg = settingsService.getSettings(uid);
        return ankiClient.checkConnection(cfg.getOrDefault("anki_url", "http://127.0.0.1:8765"));
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, Object> ankiSync(String uid) {
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> rows = flashcardRepository.findUnsyncedAnkiFlashcards(uid);
        try {
            Map<String, Object> res = ankiClient.syncCards(
                    rows,
                    cfg.getOrDefault("anki_deck", "DailyTranslate::FSRS"),
                    cfg.getOrDefault("anki_url", "http://127.0.0.1:8765")
            );
            List<Integer> syncedIds = (List<Integer>) res.getOrDefault("synced_ids", List.of());
            for (Integer id : syncedIds) {
                flashcardRepository.markAnkiSynced(id);
            }
            return res;
        } catch (RuntimeException ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, ex.getMessage());
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, Object> syncSupabase(String uid) {
        cloudHydrationService.hydrateFlashcards(uid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        boolean hasOwn = settingsService.hasPersonalSupabase(uid);
        List<Map<String, Object>> rows = flashcardRepository.findFlashcardsByUser(uid);
        if (rows.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Chưa có thẻ nào trong kho ôn tập.");
        Map<String, Object> grouped = llmClient.groupFlashcardsByTopic(rows, cfg);
        List<Map<String, Object>> decks = (List<Map<String, Object>>) grouped.getOrDefault("decks", List.of());
        String supaUrl = cfg.getOrDefault("supabase_url", "").trim();
        String supaKey = cfg.getOrDefault("supabase_key", "").trim();
        boolean allowPush = !supaUrl.isEmpty() && !supaKey.isEmpty() && (uid.isEmpty() || "local-admin".equals(uid) || hasOwn);
        boolean synced = false;
        String msg = "Đã gom " + rows.size() + " thẻ thành " + decks.size() + " chủ đề!";
        if (allowPush) {
            Map<String, Integer> pushRes = supabaseClient.pushDecks(supaUrl, supaKey, decks);
            synced = true;
            for (Map<String, Object> r : rows) {
                flashcardRepository.deleteFlashcardById(r.get("id"));
                supabaseClient.deleteFlashcard(supaUrl, supaKey, uid, String.valueOf(r.get("back_en")));
            }
            msg = "Đã đồng bộ " + pushRes.get("cards_synced") + " thẻ lên Supabase!";
        } else {
            msg += " (Tài khoản của bạn chưa cấu hình Supabase cá nhân nên chỉ xem trước trên web.)";
        }
        return Map.of("decks", decks, "decks_count", decks.size(), "cards_count", rows.size(), "supabase_synced", synced, "message", msg);
    }

    @Override
    public List<Map<String, Object>> listKnownVocab(String uid) {
        return flashcardRepository.findKnownVocabByUser(uid);
    }

    @Override
    public Map<String, Object> addKnownVocab(String uid, Map<String, String> body) {
        String term = body.getOrDefault("term_en", "").trim().toLowerCase(Locale.ROOT);
        if (term.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng cung cấp từ/cụm tiếng Anh.");
        flashcardRepository.insertKnownVocabIgnore(uid, term, body.getOrDefault("vi_phrase", "").trim(), Instant.now().toString());
        return flashcardRepository.findKnownVocabByTerm(uid, term);
    }

    @Override
    public void deleteKnownVocab(String uid, int vocabId) {
        int del = flashcardRepository.deleteKnownVocab(vocabId, uid);
        if (del == 0) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy từ đã biết.");
    }

    private int getOrCreateQuickTranslateLesson(String uid) {
        List<Integer> ids = flashcardRepository.findQuickTranslateLessonId(uid);
        if (!ids.isEmpty()) return ids.get(0);
        return flashcardRepository.createQuickTranslateLesson(uid, Instant.now().toString());
    }
}
