package com.dailytranslate.auth.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

@Entity
@Table(name = "local_sessions", indexes = {
        @Index(name = "idx_local_sessions_user_id", columnList = "user_id")
})
public class LocalSession {

    @Id
    @Column(name = "token_hash", nullable = false, length = 128)
    private String tokenHash;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private LocalUser user;

    @Column(name = "expires_at", nullable = false, length = 64)
    private String expiresAt;

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public LocalSession() {}

    public LocalSession(String tokenHash, LocalUser user, String expiresAt, String createdAt) {
        this.tokenHash = tokenHash;
        this.user = user;
        this.expiresAt = expiresAt;
        this.createdAt = createdAt;
    }

    public String getTokenHash() { return tokenHash; }
    public void setTokenHash(String tokenHash) { this.tokenHash = tokenHash; }

    public LocalUser getUser() { return user; }
    public void setUser(LocalUser user) { this.user = user; }

    public String getExpiresAt() { return expiresAt; }
    public void setExpiresAt(String expiresAt) { this.expiresAt = expiresAt; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
