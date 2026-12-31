package com.dailytranslate.flashcard.repository;

import com.dailytranslate.common.config.DbHelper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class FlashcardRepository {
    private final JdbcTemplate jdbc;

    public FlashcardRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> findFlashcardsByUser(String uid) {
        return jdbc.queryForList(
                """
                SELECT f.*, a.title AS lesson_title
                FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id
                WHERE a.user_id = ? ORDER BY f.id DESC
                """, uid
        );
    }

    public List<Map<String, Object>> findUnsyncedAnkiFlashcards(String uid) {
        return jdbc.queryForList(
                "SELECT f.* FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE f.anki_synced = 0 AND a.user_id = ?",
                uid
        );
    }

    public List<Map<String, Object>> findLessonTitleByIdAndUser(int lessonId, String uid) {
        return jdbc.queryForList(
                "SELECT l.id, a.title FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?",
                lessonId, uid
        );
    }

    public List<Map<String, Object>> findExistingFlashcardByBackEn(String backEn, String uid) {
        return jdbc.queryForList(
                "SELECT f.* FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE LOWER(TRIM(f.back_en)) = LOWER(?) AND a.user_id = ? LIMIT 1",
                backEn, uid
        );
    }

    public int insertFlashcard(String uid, int lessonId, String frontVi, String backEn, String pos, String note, String now) {
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)",
                uid, lessonId, frontVi, backEn, pos, note, now
        );
    }

    public int deleteAllFlashcardsByUser(String uid) {
        return jdbc.update(
                "DELETE FROM flashcards WHERE lesson_id IN (SELECT l.id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?)",
                uid
        );
    }

    public List<String> findFlashcardBackEnByIdAndUser(int cardId, String uid) {
        return jdbc.queryForList(
                "SELECT f.back_en FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE f.id = ? AND a.user_id = ?",
                String.class, cardId, uid
        );
    }

    public void deleteFlashcardByIdAndUser(int cardId, String uid) {
        jdbc.update(
                "DELETE FROM flashcards WHERE id = ? AND lesson_id IN (SELECT l.id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?)",
                cardId, uid
        );
    }

    public void deleteFlashcardById(Object cardId) {
        jdbc.update("DELETE FROM flashcards WHERE id = ?", cardId);
    }

    public void markAnkiSynced(int cardId) {
        jdbc.update("UPDATE flashcards SET anki_synced = 1 WHERE id = ?", cardId);
    }

    public List<Integer> findQuickTranslateLessonId(String uid) {
        return jdbc.queryForList(
                "SELECT l.id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.source_name = 'Dịch Nhanh' AND a.user_id = ? LIMIT 1",
                Integer.class, uid
        );
    }

    public int createQuickTranslateLesson(String uid, String now) {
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

    public List<Map<String, Object>> findKnownVocabByUser(String uid) {
        return jdbc.queryForList("SELECT id, term_en, vi_phrase, created_at FROM known_vocab WHERE user_id = ? ORDER BY id DESC", uid);
    }

    public void insertKnownVocabIgnore(String uid, String termEn, String viPhrase, String now) {
        jdbc.update(
                "INSERT OR IGNORE INTO known_vocab (user_id, term_en, vi_phrase, created_at) VALUES (?, ?, ?, ?)",
                uid, termEn, viPhrase, now
        );
    }

    public Map<String, Object> findKnownVocabByTerm(String uid, String termEn) {
        return jdbc.queryForMap(
                "SELECT id, term_en, vi_phrase, created_at FROM known_vocab WHERE user_id = ? AND term_en = ?",
                uid, termEn
        );
    }

    public int deleteKnownVocab(int vocabId, String uid) {
        return jdbc.update("DELETE FROM known_vocab WHERE id = ? AND user_id = ?", vocabId, uid);
    }
}
