package com.dailytranslate.lesson.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

@Entity
@Table(name = "attempts", indexes = {
        @Index(name = "idx_attempts_lesson_id", columnList = "lesson_id")
})
public class Attempt {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lesson_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Lesson lesson;

    @Column(name = "round", nullable = false)
    private int round;

    @Column(name = "user_translation", nullable = false, columnDefinition = "TEXT")
    private String userTranslation;

    @Column(name = "mqm_errors_json", nullable = false, columnDefinition = "TEXT")
    private String mqmErrorsJson = "[]";

    @Column(name = "score_summary_json", nullable = false, columnDefinition = "TEXT")
    private String scoreSummaryJson = "{}";

    @Column(name = "native_polish", nullable = false, columnDefinition = "TEXT")
    private String nativePolish = "";

    @Column(name = "reference_translation", nullable = false, columnDefinition = "TEXT")
    private String referenceTranslation = "";

    @Column(name = "target_sentence", nullable = false, columnDefinition = "TEXT")
    private String targetSentence = "";

    @Column(name = "independence_score")
    private Integer independenceScore = 100;

    @Column(name = "revealed_hints_count", nullable = false)
    private int revealedHintsCount = 0;

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public Attempt() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public Lesson getLesson() { return lesson; }
    public void setLesson(Lesson lesson) { this.lesson = lesson; }

    public int getRound() { return round; }
    public void setRound(int round) { this.round = round; }

    public String getUserTranslation() { return userTranslation; }
    public void setUserTranslation(String userTranslation) { this.userTranslation = userTranslation; }

    public String getMqmErrorsJson() { return mqmErrorsJson; }
    public void setMqmErrorsJson(String mqmErrorsJson) { this.mqmErrorsJson = mqmErrorsJson; }

    public String getScoreSummaryJson() { return scoreSummaryJson; }
    public void setScoreSummaryJson(String scoreSummaryJson) { this.scoreSummaryJson = scoreSummaryJson; }

    public String getNativePolish() { return nativePolish; }
    public void setNativePolish(String nativePolish) { this.nativePolish = nativePolish; }

    public String getReferenceTranslation() { return referenceTranslation; }
    public void setReferenceTranslation(String referenceTranslation) { this.referenceTranslation = referenceTranslation; }

    public String getTargetSentence() { return targetSentence; }
    public void setTargetSentence(String targetSentence) { this.targetSentence = targetSentence; }

    public Integer getIndependenceScore() { return independenceScore; }
    public void setIndependenceScore(Integer independenceScore) { this.independenceScore = independenceScore; }

    public int getRevealedHintsCount() { return revealedHintsCount; }
    public void setRevealedHintsCount(int revealedHintsCount) { this.revealedHintsCount = revealedHintsCount; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
