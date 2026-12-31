package com.dailytranslate.flashcard.entity;

import com.dailytranslate.lesson.entity.Lesson;
import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

@Entity
@Table(name = "flashcards", indexes = {
        @Index(name = "idx_flashcards_user_id", columnList = "user_id"),
        @Index(name = "idx_flashcards_lesson_id", columnList = "lesson_id")
})
public class Flashcard {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "user_id", nullable = false, length = 128)
    private String userId = "";

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "lesson_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Lesson lesson;

    @Column(name = "front_vi", nullable = false, columnDefinition = "TEXT")
    private String frontVi;

    @Column(name = "back_en", nullable = false, columnDefinition = "TEXT")
    private String backEn;

    @Column(name = "pos", nullable = false, length = 128)
    private String pos = "";

    @Column(name = "note", nullable = false, columnDefinition = "TEXT")
    private String note = "";

    @Column(name = "anki_synced", nullable = false)
    private boolean ankiSynced = false;

    @Column(name = "created_at", nullable = false, length = 64)
    private String createdAt;

    public Flashcard() {}

    public Integer getId() { return id; }
    public void setId(Integer id) { this.id = id; }

    public String getUserId() { return userId; }
    public void setUserId(String userId) { this.userId = userId; }

    public Lesson getLesson() { return lesson; }
    public void setLesson(Lesson lesson) { this.lesson = lesson; }

    public String getFrontVi() { return frontVi; }
    public void setFrontVi(String frontVi) { this.frontVi = frontVi; }

    public String getBackEn() { return backEn; }
    public void setBackEn(String backEn) { this.backEn = backEn; }

    public String getPos() { return pos; }
    public void setPos(String pos) { this.pos = pos; }

    public String getNote() { return note; }
    public void setNote(String note) { this.note = note; }

    public boolean isAnkiSynced() { return ankiSynced; }
    public void setAnkiSynced(boolean ankiSynced) { this.ankiSynced = ankiSynced; }

    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
