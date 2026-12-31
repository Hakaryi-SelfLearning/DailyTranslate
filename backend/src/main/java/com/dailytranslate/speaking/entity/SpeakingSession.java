package com.dailytranslate.speaking.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

@Entity
@Table(name = "speaking_sessions", indexes = {
        @Index(name = "idx_speaking_sessions_user_updated", columnList = "user_id, updated_at")
})
public class SpeakingSession {

    @Id
    @Column(name = "id", nullable = false, length = 128)
    private String id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @Column(name = "topic", nullable = false, columnDefinition = "TEXT")
    private String topic;

    @Column(name = "level", nullable = false, length = 32)
    private String level = "A2-B1";

    @Column(name = "eval_interval", nullable = false)
    private int evalInterval = 3;

    @Column(name = "turns_count", nullable = false)
    private int turnsCount = 0;

    @Column(name = "messages_json", nullable = false, columnDefinition = "TEXT")
    private String messagesJson = "[]";

    @Column(name = "evaluations_json", nullable = false, columnDefinition = "TEXT")
    private String evaluationsJson = "[]";

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    @Column(name = "updated_at", nullable = false, length = 64)
    private String updatedAt;

    public SpeakingSession() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getTopic() { return topic; }
    public void setTopic(String topic) { this.topic = topic; }

    public String getLevel() { return level; }
    public void setLevel(String level) { this.level = level; }

    public int getEvalInterval() { return evalInterval; }
    public void setEvalInterval(int evalInterval) { this.evalInterval = evalInterval; }

    public int getTurnsCount() { return turnsCount; }
    public void setTurnsCount(int turnsCount) { this.turnsCount = turnsCount; }

    public String getMessagesJson() { return messagesJson; }
    public void setMessagesJson(String messagesJson) { this.messagesJson = messagesJson; }

    public String getEvaluationsJson() { return evaluationsJson; }
    public void setEvaluationsJson(String evaluationsJson) { this.evaluationsJson = evaluationsJson; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }

    public String getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}
