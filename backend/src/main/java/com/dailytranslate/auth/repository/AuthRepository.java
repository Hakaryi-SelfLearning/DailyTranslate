package com.dailytranslate.auth.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;

@Repository
public class AuthRepository {
    private final JdbcTemplate jdbc;

    public AuthRepository(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<Map<String, Object>> findLocalUserByIdentifier(String identifier) {
        return jdbc.queryForList(
                "SELECT id, username, email, full_name, password_hash FROM local_users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?) LIMIT 1",
                identifier, identifier
        );
    }

    public List<Map<String, Object>> findLocalUserById(String userId) {
        return jdbc.queryForList(
                "SELECT username, email, full_name, password_hash FROM local_users WHERE id = ? LIMIT 1",
                userId
        );
    }

    public void insertLocalSession(String tokenHash, String userId, String expiresAt, String createdAt) {
        jdbc.update(
                "INSERT INTO local_sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)",
                tokenHash, userId, expiresAt, createdAt
        );
    }

    public List<Map<String, Object>> findSessionWithUser(String tokenHash) {
        return jdbc.queryForList(
                """
                SELECT u.id, u.email, u.full_name, s.expires_at
                FROM local_sessions s
                JOIN local_users u ON u.id = s.user_id
                WHERE s.token_hash = ? LIMIT 1
                """,
                tokenHash
        );
    }

    public void deleteSessionByTokenHash(String tokenHash) {
        jdbc.update("DELETE FROM local_sessions WHERE token_hash = ?", tokenHash);
    }

    public void upsertLocalUser(String userId, String username, String email, String fullName, String passwordHash, String role, String createdAt) {
        jdbc.update(
                """
                INSERT INTO local_users (id, username, email, full_name, password_hash, role, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    username = excluded.username,
                    email = excluded.email,
                    full_name = excluded.full_name,
                    password_hash = excluded.password_hash,
                    role = excluded.role
                """,
                userId, username, email, fullName, passwordHash, role, createdAt
        );
    }
}
