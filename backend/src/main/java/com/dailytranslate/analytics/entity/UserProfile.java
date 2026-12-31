package com.dailytranslate.analytics.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "user_profiles")
public class UserProfile {

    @Id
    @Column(name = "user_id", nullable = false, length = 128)
    private String userId;

    @Column(name = "display_name", nullable = false, length = 128)
    private String displayName = "";

    @Column(name = "bio", nullable = false, columnDefinition = "TEXT")
    private String bio = "";

    @Column(name = "target_cefr", nullable = false, length = 8)
    private String targetCefr = "B2";

    @Column(name = "daily_goal_minutes", nullable = false)
    private int dailyGoalMinutes = 15;

    @Column(name = "avatar_emoji", nullable = false, length = 32)
    private String avatarEmoji = "🎓";

    @Column(name = "updated_at", nullable = false, length = 64)
    private String updatedAt;

    public UserProfile() {}

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getDisplayName() { return displayName; }
    public void setDisplayName(String displayName) { this.displayName = displayName; }

    public String getBio() { return bio; }
    public void setBio(String bio) { this.bio = bio; }

    public String getTargetCefr() { return targetCefr; }
    public void setTargetCefr(String targetCefr) { this.targetCefr = targetCefr; }

    public int getDailyGoalMinutes() { return dailyGoalMinutes; }
    public void setDailyGoalMinutes(int dailyGoalMinutes) { this.dailyGoalMinutes = dailyGoalMinutes; }

    public String getAvatarEmoji() { return avatarEmoji; }
    public void setAvatarEmoji(String avatarEmoji) { this.avatarEmoji = avatarEmoji; }

    public String getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(String updatedAt) { this.updatedAt = updatedAt; }
}
