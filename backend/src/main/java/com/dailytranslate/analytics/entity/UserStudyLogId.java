package com.dailytranslate.analytics.entity;

import java.io.Serializable;
import java.util.Objects;

public class UserStudyLogId implements Serializable {
    private String userId;
    private String studyDate;

    public UserStudyLogId() {}

    public UserStudyLogId(String userId, String studyDate) {
        this.userId = userId;
        this.studyDate = studyDate;
    }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getStudyDate() { return studyDate; }
    public void setStudyDate(String studyDate) { this.studyDate = studyDate; }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof UserStudyLogId that)) return false;
        return Objects.equals(userId, that.userId) && Objects.equals(studyDate, that.studyDate);
    }

    @Override
    public int hashCode() {
        return Objects.hash(userId, studyDate);
    }
}
