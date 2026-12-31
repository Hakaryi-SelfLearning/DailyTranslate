package com.dailytranslate.lesson.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

@Entity
@Table(name = "lessons", indexes = {
        @Index(name = "idx_lessons_article_id", columnList = "article_id")
})
public class Lesson {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "article_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Article article;

    @Column(name = "topic_domain", nullable = false, length = 255)
    private String topicDomain = "";

    @Column(name = "topic_register", nullable = false, length = 64)
    private String topicRegister = "reflective";

    @Column(name = "vocab_hints_json", nullable = false, columnDefinition = "TEXT")
    private String vocabHintsJson = "[]";

    @Column(name = "grammar_hints_json", nullable = false, columnDefinition = "TEXT")
    private String grammarHintsJson = "[]";

    @Column(name = "status", nullable = false, length = 32)
    private String status = "new";

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public Lesson() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public Article getArticle() { return article; }
    public void setArticle(Article article) { this.article = article; }

    public String getTopicDomain() { return topicDomain; }
    public void setTopicDomain(String topicDomain) { this.topicDomain = topicDomain; }

    public String getTopicRegister() { return topicRegister; }
    public void setTopicRegister(String topicRegister) { this.topicRegister = topicRegister; }

    public String getVocabHintsJson() { return vocabHintsJson; }
    public void setVocabHintsJson(String vocabHintsJson) { this.vocabHintsJson = vocabHintsJson; }

    public String getGrammarHintsJson() { return grammarHintsJson; }
    public void setGrammarHintsJson(String grammarHintsJson) { this.grammarHintsJson = grammarHintsJson; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
