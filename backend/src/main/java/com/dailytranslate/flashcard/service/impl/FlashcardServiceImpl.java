package com.dailytranslate.flashcard.service.impl;

import com.dailytranslate.common.exception.ApiException;
import com.dailytranslate.flashcard.client.AnkiClient;
import com.dailytranslate.flashcard.entity.Flashcard;
import com.dailytranslate.flashcard.entity.KnownVocab;
import com.dailytranslate.flashcard.repository.FlashcardRepository;
import com.dailytranslate.flashcard.repository.KnownVocabRepository;
import com.dailytranslate.flashcard.service.FlashcardService;
import com.dailytranslate.lesson.entity.Article;
import com.dailytranslate.lesson.entity.Lesson;
import com.dailytranslate.lesson.repository.ArticleRepository;
import com.dailytranslate.lesson.repository.LessonRepository;
import com.dailytranslate.settings.client.LlmClient;
import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.service.CloudHydrationService;
import com.dailytranslate.settings.service.SettingsService;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Service
public class FlashcardServiceImpl implements FlashcardService {
    private final FlashcardRepository flashcardRepository;
    private final KnownVocabRepository knownVocabRepository;
    private final LessonRepository lessonRepository;
    private final ArticleRepository articleRepository;
    private final SettingsService settingsService;
    private final AnkiClient ankiClient;
    private final SupabaseClient supabaseClient;
    private final LlmClient llmClient;
    private final CloudHydrationService cloudHydrationService;

    public FlashcardServiceImpl(
            FlashcardRepository flashcardRepository,
            KnownVocabRepository knownVocabRepository,
            LessonRepository lessonRepository,
            ArticleRepository articleRepository,
            SettingsService settingsService,
            AnkiClient ankiClient,
            SupabaseClient supabaseClient,
            LlmClient llmClient,
            CloudHydrationService cloudHydrationService
    ) {
        this.flashcardRepository = flashcardRepository;
        this.knownVocabRepository = knownVocabRepository;
        this.lessonRepository = lessonRepository;
        this.articleRepository = articleRepository;
        this.settingsService = settingsService;
        this.ankiClient = ankiClient;
        this.supabaseClient = supabaseClient;
        this.llmClient = llmClient;
        this.cloudHydrationService = cloudHydrationService;
    }

    @Override
    @Transactional
    public List<Map<String, Object>> listFlashcards(String uid) {
        cloudHydrationService.hydrateFlashcards(uid);
        return flashcardRepository.findByUserIdWithLesson(uid).stream().map(f -> Map.<String, Object>of(
                "id", f.getId(),
                "lesson_id", f.getLesson().getId(),
                "lesson_title", f.getLesson().getArticle().getTitle(),
                "front_vi", f.getFrontVi(),
                "back_en", f.getBackEn(),
                "pos", f.getPos(),
                "note", f.getNote(),
                "anki_synced", f.isAnkiSynced(),
                "created_at", f.getCreatedAt()
        )).toList();
    }

    @Override
    @Transactional
    public Map<String, Object> createFlashcard(String uid, Map<String, Object> body) {
        String frontVi = String.valueOf(body.getOrDefault("front_vi", "")).trim();
        String backEn = String.valueOf(body.getOrDefault("back_en", "")).trim();
        String pos = String.valueOf(body.getOrDefault("pos", "")).trim();
        String note = String.valueOf(body.getOrDefault("note", "")).trim();
        if (frontVi.isEmpty() || backEn.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng nhập đầy đủ từ vựng và nghĩa.");
        }
        Lesson targetLesson;
        String lessonTitle;
        if (body.get("lesson_id") instanceof Number n) {
            targetLesson = lessonRepository.findByIdAndUserIdWithArticle(n.intValue(), uid)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy bài học"));
            lessonTitle = targetLesson.getArticle().getTitle();
        } else {
            targetLesson = getOrCreateQuickTranslateLesson(uid);
            lessonTitle = "Từ vựng Dịch Nhanh (Anh ↔ Việt)";
        }

        List<Flashcard> existing = flashcardRepository.findByBackEnIgnoreCaseAndUserId(backEn, uid);
        if (!existing.isEmpty()) {
            Flashcard e = existing.get(0);
            return Map.of(
                    "id", e.getId(), "lesson_id", e.getLesson().getId(),
                    "front_vi", e.getFrontVi(), "back_en", e.getBackEn(),
                    "pos", e.getPos(), "note", e.getNote(),
                    "anki_synced", e.isAnkiSynced(),
                    "created_at", e.getCreatedAt(), "already_exists", true
            );
        }
        String now = Instant.now().toString();
        Flashcard f = new Flashcard();
        f.setUserId(uid);
        f.setLesson(targetLesson);
        f.setFrontVi(frontVi);
        f.setBackEn(backEn);
        f.setPos(pos);
        f.setNote(note);
        f.setAnkiSynced(false);
        f.setCreatedAt(now);
        f = flashcardRepository.save(f);

        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseClient.upsertFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, lessonTitle, frontVi, backEn, pos, note, false, now);
        return Map.of(
                "id", f.getId(), "lesson_id", targetLesson.getId(), "front_vi", frontVi, "back_en", backEn,
                "pos", pos, "note", note, "anki_synced", false, "created_at", now, "already_exists", false
        );
    }

    @Override
    @Transactional
    public int deleteAllFlashcards(String uid) {
        int count = flashcardRepository.deleteAllByArticleUserId(uid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        supabaseClient.deleteAllFlashcards(cfg.get("supabase_url"), cfg.get("supabase_key"), uid);
        return count;
    }

    @Override
    @Transactional
    public void deleteFlashcard(String uid, int cardId) {
        Flashcard card = flashcardRepository.findByIdAndUserId(cardId, uid).orElse(null);
        if (card != null) {
            String backEn = card.getBackEn();
            flashcardRepository.delete(card);
            Map<String, String> cfg = settingsService.getSettings(uid);
            supabaseClient.deleteFlashcard(cfg.get("supabase_url"), cfg.get("supabase_key"), uid, backEn);
        }
    }

    @Override
    public Map<String, Object> ankiStatus(String uid) {
        Map<String, String> cfg = settingsService.getSettings(uid);
        return ankiClient.checkConnection(cfg.getOrDefault("anki_url", "http://127.0.0.1:8765"));
    }

    @Override
    @SuppressWarnings("unchecked")
    @Transactional
    public Map<String, Object> ankiSync(String uid) {
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Flashcard> cards = flashcardRepository.findUnsyncedAnkiByUserId(uid);
        List<Map<String, Object>> rows = cards.stream().map(this::toCardMap).toList();
        try {
            Map<String, Object> res = ankiClient.syncCards(
                    rows,
                    cfg.getOrDefault("anki_deck", "DailyTranslate::FSRS"),
                    cfg.getOrDefault("anki_url", "http://127.0.0.1:8765")
            );
            List<Integer> syncedIds = (List<Integer>) res.getOrDefault("synced_ids", List.of());
            for (Flashcard f : cards) {
                if (syncedIds.contains(f.getId())) {
                    f.setAnkiSynced(true);
                    flashcardRepository.save(f);
                }
            }
            return res;
        } catch (RuntimeException ex) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, ex.getMessage());
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    @Transactional
    public Map<String, Object> syncSupabase(String uid) {
        cloudHydrationService.hydrateFlashcards(uid);
        Map<String, String> cfg = settingsService.getSettings(uid);
        boolean hasOwn = settingsService.hasPersonalSupabase(uid);
        List<Flashcard> cards = flashcardRepository.findByUserIdWithLesson(uid);
        if (cards.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Chưa có thẻ nào trong kho ôn tập.");
        List<Map<String, Object>> rows = cards.stream().map(this::toCardMap).toList();
        Map<String, Object> grouped = llmClient.groupFlashcardsByTopic(rows, cfg);
        List<Map<String, Object>> decks = (List<Map<String, Object>>) grouped.getOrDefault("decks", List.of());
        String supaUrl = cfg.getOrDefault("supabase_url", "").trim();
        String supaKey = cfg.getOrDefault("supabase_key", "").trim();
        boolean allowPush = !supaUrl.isEmpty() && !supaKey.isEmpty() && (uid.isEmpty() || "local-admin".equals(uid) || hasOwn);
        boolean synced = false;
        String msg = "Đã gom " + cards.size() + " thẻ thành " + decks.size() + " chủ đề!";
        if (allowPush) {
            Map<String, Integer> pushRes = supabaseClient.pushDecks(supaUrl, supaKey, decks);
            synced = true;
            for (Flashcard f : cards) {
                flashcardRepository.delete(f);
                supabaseClient.deleteFlashcard(supaUrl, supaKey, uid, f.getBackEn());
            }
            msg = "Đã đồng bộ " + pushRes.get("cards_synced") + " thẻ lên Supabase!";
        } else {
            msg += " (Tài khoản của bạn chưa cấu hình Supabase cá nhân nên chỉ xem trước trên web.)";
        }
        return Map.of("decks", decks, "decks_count", decks.size(), "cards_count", cards.size(), "supabase_synced", synced, "message", msg);
    }

    @Override
    @Transactional(readOnly = true)
    public List<Map<String, Object>> listKnownVocab(String uid) {
        return knownVocabRepository.findByUserIdOrderByIdDesc(uid).stream().map(this::toKnownMap).toList();
    }

    @Override
    @Transactional
    public Map<String, Object> addKnownVocab(String uid, Map<String, String> body) {
        String term = body.getOrDefault("term_en", "").trim().toLowerCase(Locale.ROOT);
        if (term.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "Vui lòng cung cấp từ/cụm tiếng Anh.");
        KnownVocab kv = knownVocabRepository.findByUserIdAndTermEn(uid, term).orElse(null);
        if (kv == null) {
            kv = new KnownVocab();
            kv.setUserId(uid);
            kv.setTermEn(term);
            kv.setViPhrase(body.getOrDefault("vi_phrase", "").trim());
            kv.setCreatedAt(Instant.now().toString());
            kv = knownVocabRepository.save(kv);
        }
        return toKnownMap(kv);
    }

    @Override
    @Transactional
    public void deleteKnownVocab(String uid, int vocabId) {
        int del = knownVocabRepository.deleteByIdAndUserId(vocabId, uid);
        if (del == 0) throw new ApiException(HttpStatus.NOT_FOUND, "Không tìm thấy từ đã biết.");
    }

    private Lesson getOrCreateQuickTranslateLesson(String uid) {
        List<Lesson> existing = lessonRepository.findQuickTranslateLessonsByUserId(uid);
        if (!existing.isEmpty()) return existing.get(0);
        String now = Instant.now().toString();
        Article art = new Article();
        art.setUserId(uid);
        art.setTitle("Từ vựng Dịch Nhanh (Anh ↔ Việt)");
        art.setSourceName("Dịch Nhanh");
        art.setSourceUrl("");
        art.setAuthor("DailyTranslate");
        art.setRawText("Kho từ vựng lưu từ trang Dịch Nhanh.");
        art.setWordCount(0);
        art.setCoverKey("");
        art.setCreatedAt(now);
        art = articleRepository.save(art);

        Lesson lesson = new Lesson();
        lesson.setArticle(art);
        lesson.setTopicDomain("Dịch Nhanh");
        lesson.setTopicRegister("casual");
        lesson.setStatus("completed");
        lesson.setCreatedAt(now);
        return lessonRepository.save(lesson);
    }

    private Map<String, Object> toCardMap(Flashcard f) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", f.getId());
        m.put("lesson_id", f.getLesson().getId());
        m.put("lesson_title", f.getLesson().getArticle().getTitle());
        m.put("front_vi", f.getFrontVi());
        m.put("back_en", f.getBackEn());
        m.put("pos", f.getPos());
        m.put("note", f.getNote());
        m.put("anki_synced", f.isAnkiSynced() ? 1 : 0);
        m.put("created_at", f.getCreatedAt());
        return m;
    }

    private Map<String, Object> toKnownMap(KnownVocab kv) {
        return Map.of(
                "id", kv.getId(),
                "term_en", kv.getTermEn(),
                "vi_phrase", kv.getViPhrase(),
                "created_at", kv.getCreatedAt()
        );
    }
}
