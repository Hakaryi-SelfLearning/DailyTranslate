package com.dailytranslate.analytics.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "retranslation_queue", uniqueConstraints = {
        @UniqueConstraint(name = "uk_retranslation_user_lesson_src", columnNames = {"user_id", "lesson_id", "source_vi"})
}, indexes = {
        @Index(name = "idx_retranslation_user_completed_due", columnList = "user_id, completed, due_at")
})
public class RetranslationQueue {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @Column(name = "lesson_id", nullable = false)
    private int lessonId;

    @Column(name = "lesson_title", nullable = false, columnDefinition = "TEXT")
    private String lessonTitle = "";

    @Column(name = "source_vi", nullable = false, length = 500)
    private String sourceVi;

    @Column(name = "original_translation", nullable = false, columnDefinition = "TEXT")
    private String originalTranslation = "";

    @Column(name = "original_native_polish", nullable = false, columnDefinition = "TEXT")
    private String originalNativePolish = "";

    @Column(name = "original_errors_json", nullable = false, columnDefinition = "TEXT")
    private String originalErrorsJson = "[]";

    @Column(name = "stage", nullable = false)
    private int stage = 0;

    @Column(name = "due_at", nullable = false, length = 64)
    private String dueAt;

    @Column(name = "last_score")
    private Integer lastScore;

    @Column(name = "last_attempt_text", nullable = false, columnDefinition = "TEXT")
    private String lastAttemptText = "";

    @Column(name = "completed", nullable = false)
    private boolean completed = false;

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    @Column(name = "updated_at", nullable = false, length = 64)
    private String updatedAt;

    public RetranslationQueue() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public int getLessonId() { return lessonId; }
    public void setLessonId(int lessonId) { this.lessonId = lessonId; }

    public String getLessonTitle() { return lessonTitle; }
    public void setLessonTitle(String lessonTitle) { this.lessonTitle = lessonTitle; }

    public String getSourceVi() { return sourceVi; }
    public void setSourceVi(String sourceVi) { this.sourceVi = sourceVi; }

    public String getOriginalTranslation() { return originalTranslation; }
    public void setOriginalTranslation(String originalTranslation) { this.originalTranslation = originalTranslation; }

    public String getOriginalNativePolish() { return originalNativePolish; }
    public void setOriginalNativePolish(String originalNativePolish) { this.originalNativePolish = originalNativePolish; }

    public String getOriginalErrorsJson() { return originalErrorsJson; }
    public void setOriginalErrorsJson(String originalErrorsJson) { this.originalErrorsJson = originalErrorsJson; }

    public int getStage() { return stage; }
    public void setStage(int stage) { this.stage = stage; }

    public String getDueAt() { return dueAt; }
    public void setDueAt(String dueAt) { this.dueAt = dueAt; }

    public Integer getLastScore() { return lastScore; }
    public void setLastScore(Integer lastScore) { this.lastScore = lastScore; }

    public String getLastAttemptText() { return lastAttemptText; }
    public void setLastAttemptText(String lastAttemptText) { this.lastAttemptText = lastAttemptText; }

    public boolean isCompleted() { return completed; }
    public void setCompleted(boolean completed) { this.completed = completed; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }

    public String getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}
