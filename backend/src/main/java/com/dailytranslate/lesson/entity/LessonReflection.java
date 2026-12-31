package com.dailytranslate.lesson.entity;

import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

@Entity
@Table(name = "lesson_reflections", indexes = {
        @Index(name = "idx_lesson_reflections_user_id", columnList = "user_id"),
        @Index(name = "idx_lesson_reflections_lesson_id", columnList = "lesson_id")
})
public class LessonReflection {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lesson_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Lesson lesson;

    @Column(name = "attempt_id")
    private Integer attemptId;

    @Column(name = "selected_errors_json", nullable = false, columnDefinition = "TEXT")
    private String selectedErrorsJson = "[]";

    @Column(name = "note", nullable = false, columnDefinition = "TEXT")
    private String note = "";

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public LessonReflection() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public Lesson getLesson() { return lesson; }
    public void setLesson(Lesson lesson) { this.lesson = lesson; }

    public Integer getAttemptId() { return attemptId; }
    public void setAttemptId(Integer attemptId) { this.attemptId = attemptId; }

    public String getSelectedErrorsJson() { return selectedErrorsJson; }
    public void setSelectedErrorsJson(String selectedErrorsJson) { this.selectedErrorsJson = selectedErrorsJson; }

    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
