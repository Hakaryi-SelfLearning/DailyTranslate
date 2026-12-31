package com.dailytranslate.analytics.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "user_achievements", uniqueConstraints = {
        @UniqueConstraint(name = "uk_user_achievements_user_ach", columnNames = {"user_id", "achievement_id"})
})
public class UserAchievement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @Column(name = "achievement_id", nullable = false, length = 128)
    private String achievementId;

    @Column(name = "unlocked_at", nullable = false, length = 64)
    private String unlockedAt;

    public UserAchievement() {}

    public UserAchievement(String userId, String achievementId, String unlockedAt) {
        this.userId = userId;
        this.achievementId = achievementId;
        this.unlockedAt = unlockedAt;
    }

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getAchievementId() { return achievementId; }
    public void setAchievementId(String achievementId) { this.achievementId = achievementId; }

    public String getUnlockedAt() { return unlockedAt; }
    public void setUnlockedAt(String unlockedAt) { this.unlockedAt = unlockedAt; }
}
