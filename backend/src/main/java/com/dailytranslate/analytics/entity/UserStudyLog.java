package com.dailytranslate.analytics.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

@Entity
@Table(name = "user_study_logs")
@IdClass(UserStudyLogId.class)
public class UserStudyLog {

    @Id
    @Column(name = "user_id", nullable = false, length = 128)
    private String userId;

    @Id
    @Column(name = "study_date", nullable = false, length = 32)
    private String studyDate;

    @Column(name = "actions_count", nullable = false)
    private int actionsCount = 1;

    @Column(name = "updated_at", nullable = false, length = 64)
    private String updatedAt;

    public UserStudyLog() {}

    public UserStudyLog(String userId, String studyDate, int actionsCount, String updatedAt) {
        this.userId = userId;
        this.studyDate = studyDate;
        this.actionsCount = actionsCount;
        this.updatedAt = updatedAt;
    }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getStudyDate() { return studyDate; }
    public void setStudyDate(String studyDate) { this.studyDate = studyDate; }

    public int getActionsCount() { return actionsCount; }
    public void setActionsCount(int actionsCount) { this.actionsCount = actionsCount; }

    public String getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}
