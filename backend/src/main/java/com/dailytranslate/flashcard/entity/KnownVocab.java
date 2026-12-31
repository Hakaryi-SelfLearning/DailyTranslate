package com.dailytranslate.flashcard.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "known_vocab", uniqueConstraints = {
        @UniqueConstraint(name = "uk_known_vocab_user_term", columnNames = {"user_id", "term_en"})
})
public class KnownVocab {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @Column(name = "term_en", nullable = false, length = 500)
    private String termEn;

    @Column(name = "vi_phrase", nullable = false, columnDefinition = "TEXT")
    private String viPhrase = "";

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public KnownVocab() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getTermEn() { return termEn; }
    public void setTermEn(String termEn) { this.termEn = termEn; }

    public String getViPhrase() { return viPhrase; }
    public void setViPhrase(String viPhrase) { this.viPhrase = viPhrase; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
