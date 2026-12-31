package com.dailytranslate.lesson.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "rss_sources", uniqueConstraints = {
        @UniqueConstraint(name = "uk_rss_sources_user_url", columnNames = {"user_id", "url"})
})
public class RssSource {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @Column(name = "name", nullable = false, length = 255)
    private String name;

    @Column(name = "url", nullable = false, length = 1000)
    private String url;

    @Column(name = "description", nullable = false, columnDefinition = "TEXT")
    private String description = "";

    @Column(name = "category", nullable = false, length = 128)
    private String category = "Đời sống";

    @Column(name = "auto_fetch", nullable = false)
    private boolean autoFetch = true;

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public RssSource() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getUrl() { return url; }
    public void setUrl(String url) { this.url = url; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public boolean isAutoFetch() { return autoFetch; }
    public void setAutoFetch(boolean autoFetch) { this.autoFetch = autoFetch; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
