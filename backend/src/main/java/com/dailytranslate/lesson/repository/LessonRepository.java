package com.dailytranslate.lesson.repository;

import com.dailytranslate.common.config.DbHelper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class LessonRepository {
    private final JdbcTemplate jdbc;

    public LessonRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> findLessonsByUser(String uid) {
        return jdbc.queryForList(
                """
                SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count, a.cover_key
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE a.source_name != 'Dịch Nhanh' AND a.user_id = ?
                ORDER BY l.id DESC
                """, uid
        );
    }

    public List<Map<String, Object>> findLessonByIdAndUser(int lessonId, String uid) {
        return jdbc.queryForList(
                """
                SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count, a.cover_key
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE l.id = ? AND a.user_id = ?
                """, lessonId, uid
        );
    }

    public List<Map<String, Object>> findLessonForScaffold(int lessonId, String uid) {
        return jdbc.queryForList(
                "SELECT l.id, a.raw_text FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?",
                lessonId, uid
        );
    }

    public List<Map<String, Object>> findLessonForAttempt(int lessonId, String uid) {
        return jdbc.queryForList(
                "SELECT l.id, l.vocab_hints_json, a.raw_text, a.title FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?",
                lessonId, uid
        );
    }

    public List<Map<String, Object>> findArticleIdByLessonAndUser(int lessonId, String uid) {
        return jdbc.queryForList(
                "SELECT a.id AS article_id FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.id = ? AND a.user_id = ?",
                lessonId, uid
        );
    }

    public void deleteArticleById(Object articleId) {
        jdbc.update("DELETE FROM articles WHERE id = ?", articleId);
    }

    public List<Map<String, Object>> findRssSourcesByUser(String uid) {
        return jdbc.queryForList("SELECT * FROM rss_sources WHERE user_id = ? ORDER BY id ASC", uid);
    }

    public List<Map<String, Object>> findAutoFetchRssSourcesByUser(String uid) {
        return jdbc.queryForList("SELECT * FROM rss_sources WHERE auto_fetch = 1 AND user_id = ? ORDER BY id ASC", uid);
    }

    public void insertRssSourceIgnore(String uid, String name, String url, String desc, String cat, boolean autoFetch, String now) {
        jdbc.update(
                "INSERT OR IGNORE INTO rss_sources (user_id, name, url, description, category, auto_fetch, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
                uid, name, url, desc, cat, autoFetch ? 1 : 0, now
        );
    }

    public Map<String, Object> findRssSourceByUserAndUrl(String uid, String url) {
        return jdbc.queryForMap("SELECT * FROM rss_sources WHERE user_id = ? AND url = ? LIMIT 1", uid, url);
    }

    public void updateRssSourceAutoFetch(int id, String uid, boolean autoFetch) {
        jdbc.update("UPDATE rss_sources SET auto_fetch = ? WHERE id = ? AND user_id = ?", autoFetch ? 1 : 0, id, uid);
    }

    public Map<String, Object> findRssSourceByIdAndUser(int id, String uid) {
        return jdbc.queryForMap("SELECT * FROM rss_sources WHERE id = ? AND user_id = ?", id, uid);
    }

    public void deleteRssSource(int id, String uid) {
        jdbc.update("DELETE FROM rss_sources WHERE id = ? AND user_id = ?", id, uid);
    }

    public List<String> findExistingArticleSourceUrls(String uid) {
        return jdbc.queryForList("SELECT source_url FROM articles WHERE source_url != '' AND user_id = ?", String.class, uid);
    }

    public List<String> findKnownVocabTerms(String uid) {
        return jdbc.queryForList("SELECT term_en FROM known_vocab WHERE user_id = ? ORDER BY id DESC LIMIT 80", String.class, uid);
    }

    public int insertArticle(String uid, Object title, Object sourceName, Object sourceUrl, Object author, Object rawText, Object wordCount, String now) {
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO articles (user_id, title, source_name, source_url, author, raw_text, word_count, cover_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?)",
                uid, title, sourceName, sourceUrl, author, rawText, wordCount, now
        );
    }

    public int insertLesson(int articleId, String domain, String register, String vocabJson, String grammarJson, String now) {
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO lessons (article_id, topic_domain, topic_register, vocab_hints_json, grammar_hints_json, status, created_at) VALUES (?, ?, ?, ?, ?, 'new', ?)",
                articleId, domain, register, vocabJson, grammarJson, now
        );
    }

    public void updateLessonScaffold(int lessonId, String domain, String register, String vocabJson, String grammarJson) {
        jdbc.update(
                "UPDATE lessons SET topic_domain = ?, topic_register = ?, vocab_hints_json = ?, grammar_hints_json = ? WHERE id = ?",
                domain, register, vocabJson, grammarJson, lessonId
        );
    }

    public void updateLessonStatus(int lessonId, String status) {
        jdbc.update("UPDATE lessons SET status = ? WHERE id = ?", status, lessonId);
    }

    public void insertRound1Attempt(int lessonId, String draft, String mqmJson, String scoreJson, String targetSent, String now) {
        jdbc.update(
                "INSERT INTO attempts (lesson_id, round, user_translation, mqm_errors_json, score_summary_json, target_sentence, created_at) VALUES (?, 1, ?, ?, ?, ?, ?)",
                lessonId, draft, mqmJson, scoreJson, targetSent, now
        );
    }

    public int insertRound2Attempt(int lessonId, String rev, String mqmJson, String scoreJson, String polish, String ref, String targetSent, int independence, int revealed, String now) {
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO attempts (lesson_id, round, user_translation, mqm_errors_json, score_summary_json, native_polish, reference_translation, target_sentence, independence_score, revealed_hints_count, created_at) VALUES (?, 2, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                lessonId, rev, mqmJson, scoreJson, polish, ref, targetSent, independence, revealed, now
        );
    }

    public int insertFlashcard(String uid, int lessonId, String frontVi, String backEn, String pos, String note, String now) {
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO flashcards (user_id, lesson_id, front_vi, back_en, pos, note, anki_synced, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)",
                uid, lessonId, frontVi, backEn, pos, note, now
        );
    }

    public void upsertRetranslationItem(String uid, int lessonId, String lessonTitle, String sourceVi, String originalTranslation, String originalPolish, String errorsJson, String dueAt, String now) {
        jdbc.update(
                """
                INSERT INTO retranslation_queue (user_id, lesson_id, lesson_title, source_vi, original_translation, original_native_polish, original_errors_json, stage, due_at, completed, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?)
                ON CONFLICT(user_id, lesson_id, source_vi) DO UPDATE SET
                    original_translation = excluded.original_translation,
                    original_native_polish = excluded.original_native_polish,
                    stage = 0, due_at = excluded.due_at, completed = 0, updated_at = excluded.updated_at
                """,
                uid, lessonId, lessonTitle, sourceVi, originalTranslation, originalPolish, errorsJson, dueAt, now, now
        );
    }

    public List<Map<String, Object>> findAttemptsByLesson(int lessonId) {
        return jdbc.queryForList("SELECT * FROM attempts WHERE lesson_id = ? ORDER BY id ASC", lessonId);
    }

    public List<Map<String, Object>> findReflectionsByLesson(int lessonId, String uid) {
        return jdbc.queryForList("SELECT * FROM lesson_reflections WHERE lesson_id = ? AND user_id = ? ORDER BY id DESC", lessonId, uid);
    }

    public int insertReflection(String uid, int lessonId, Integer attemptId, String selectedErrorsJson, String note, String now) {
        return DbHelper.insertAndGetId(
                jdbc,
                "INSERT INTO lesson_reflections (user_id, lesson_id, attempt_id, selected_errors_json, note, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                uid, lessonId, attemptId, selectedErrorsJson, note, now
        );
    }
}
