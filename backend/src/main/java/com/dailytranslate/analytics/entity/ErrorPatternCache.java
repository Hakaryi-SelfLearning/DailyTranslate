package com.dailytranslate.analytics.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "error_pattern_cache")
public class ErrorPatternCache {

    @Id
    @Column(name = "user_id", nullable = false, length = 128)
    private String userId;

    @Column(name = "patterns_json", nullable = false, columnDefinition = "TEXT")
    private String patternsJson = "[]";

    @Column(name = "summary_vi", nullable = false, columnDefinition = "TEXT")
    private String summaryVi = "";

    @Column(name = "analyzed_error_count", nullable = false)
    private int analyzedErrorCount = 0;

    @Column(name = "updated_at", nullable = false, length = 64)
    private String updatedAt;

    public ErrorPatternCache() {}

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getPatternsJson() { return patternsJson; }
    public void setPatternsJson(String patternsJson) { this.patternsJson = patternsJson; }

    public String getSummaryVi() { return summaryVi; }
    public void setSummaryVi(String summaryVi) { this.summaryVi = summaryVi; }

    public int getAnalyzedErrorCount() { return analyzedErrorCount; }
    public void setAnalyzedErrorCount(int analyzedErrorCount) { this.analyzedErrorCount = analyzedErrorCount; }

    public String getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}
