package com.dailytranslate.lesson.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "articles", indexes = {
        @Index(name = "idx_articles_user_id", columnList = "user_id")
})
public class Article {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @Column(name = "title", nullable = false, columnDefinition = "TEXT")
    private String title;

    @Column(name = "source_name", nullable = false, length = 255)
    private String sourceName = "Tự nhập";

    @Column(name = "source_url", nullable = false, columnDefinition = "TEXT")
    private String sourceUrl = "";

    @Column(name = "author", nullable = false, length = 255)
    private String author = "Sưu tầm cá nhân";

    @Column(name = "raw_text", nullable = false, columnDefinition = "TEXT")
    private String rawText;

    @Column(name = "word_count", nullable = false)
    private int wordCount;

    @Column(name = "cover_key", nullable = false, length = 255)
    private String coverKey = "";

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public Article() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public String getSourceName() { return sourceName; }
    public void setSourceName(String sourceName) { this.sourceName = sourceName; }

    public String getSourceUrl() { return sourceUrl; }
    public void setSourceUrl(String sourceUrl) { this.sourceUrl = sourceUrl; }

    public String getAuthor() { return author; }
    public void setAuthor(String author) { this.author = author; }

    public String getRawText() { return rawText; }
    public void setRawText(String rawText) { this.rawText = rawText; }

    public int getWordCount() { return wordCount; }
    public void setWordCount(int wordCount) { this.wordCount = wordCount; }

    public String getCoverKey() { return coverKey; }
    public void setCoverKey(String coverKey) { this.coverKey = coverKey; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
