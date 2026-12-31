package com.dailytranslate.health.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class PublicLessonRepository {
    private final JdbcTemplate jdbc;

    public PublicLessonRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> findPublicLessons() {
        return jdbc.queryForList(
                """
                SELECT l.id, l.topic_domain, l.topic_register, l.created_at,
                       a.title, a.source_name, a.raw_text, a.word_count
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE a.source_name = 'Bài học mẫu' OR a.user_id = ''
                ORDER BY l.id DESC LIMIT 24
                """
        );
    }

    public List<Map<String, Object>> findPublicLessonById(int id) {
        return jdbc.queryForList(
                """
                SELECT l.*, a.title, a.source_name, a.source_url, a.author, a.raw_text, a.word_count
                FROM lessons l JOIN articles a ON a.id = l.article_id
                WHERE l.id = ? LIMIT 1
                """, id
        );
    }
}
