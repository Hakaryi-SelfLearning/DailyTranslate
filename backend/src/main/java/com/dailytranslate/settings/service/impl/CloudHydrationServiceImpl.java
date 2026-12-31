package com.dailytranslate.settings.service.impl;

import com.dailytranslate.analytics.entity.UserStudyLog;
import com.dailytranslate.analytics.entity.UserStudyLogId;
import com.dailytranslate.analytics.repository.UserStudyLogRepository;
import com.dailytranslate.flashcard.entity.Flashcard;
import com.dailytranslate.flashcard.repository.FlashcardRepository;
import com.dailytranslate.lesson.entity.Article;
import com.dailytranslate.lesson.entity.Attempt;
import com.dailytranslate.lesson.entity.Lesson;
import com.dailytranslate.lesson.repository.ArticleRepository;
import com.dailytranslate.lesson.repository.AttemptRepository;
import com.dailytranslate.lesson.repository.LessonRepository;
import com.dailytranslate.settings.client.SupabaseClient;
import com.dailytranslate.settings.service.CloudHydrationService;
import com.dailytranslate.settings.service.SettingsService;
import com.dailytranslate.speaking.entity.SpeakingSession;
import com.dailytranslate.speaking.repository.SpeakingSessionRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Restores persisted user data from Supabase cloud tables into the primary JPA database
 * once per user per process lifetime.
 */
@Service
public class CloudHydrationServiceImpl implements CloudHydrationService {
    private final UserStudyLogRepository userStudyLogRepository;
    private final LessonRepository lessonRepository;
    private final ArticleRepository articleRepository;
    private final AttemptRepository attemptRepository;
    private final FlashcardRepository flashcardRepository;
    private final SpeakingSessionRepository speakingSessionRepository;
    private final SettingsService settingsService;
    private final SupabaseClient supabaseClient;

    private final Set<String> streakSyncedUsers = ConcurrentHashMap.newKeySet();
    private final Set<String> attemptsSyncedUsers = ConcurrentHashMap.newKeySet();
    private final Set<String> flashcardsSyncedUsers = ConcurrentHashMap.newKeySet();
    private final Set<String> speakingSyncedUsers = ConcurrentHashMap.newKeySet();

    public CloudHydrationServiceImpl(
            UserStudyLogRepository userStudyLogRepository,
            LessonRepository lessonRepository,
            ArticleRepository articleRepository,
            AttemptRepository attemptRepository,
            FlashcardRepository flashcardRepository,
            SpeakingSessionRepository speakingSessionRepository,
            SettingsService settingsService,
            SupabaseClient supabaseClient
    ) {
        this.userStudyLogRepository = userStudyLogRepository;
        this.lessonRepository = lessonRepository;
        this.articleRepository = articleRepository;
        this.attemptRepository = attemptRepository;
        this.flashcardRepository = flashcardRepository;
        this.speakingSessionRepository = speakingSessionRepository;
        this.settingsService = settingsService;
        this.supabaseClient = supabaseClient;
    }

    private boolean isSkipped(String uid) {
        return uid == null || uid.startsWith("guest_");
    }

    @Override
    @Transactional
    public void hydrateStudyLogs(String uid) {
        if (isSkipped(uid) || streakSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchStudyLogs(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        String now = Instant.now().toString();
        for (Map<String, Object> row : remote) {
            String studyDate = str(row.get("study_date")).trim();
            if (studyDate.isEmpty()) continue;
            try {
                LocalDate.parse(studyDate);
            } catch (Exception ignored) {
                continue;
            }
            int actions = Math.max(1, toInt(row.get("actions_count"), 1));
            String updatedAt = nonBlank(str(row.get("updated_at")), now);
            UserStudyLogId id = new UserStudyLogId(uid, studyDate);
            UserStudyLog existing = userStudyLogRepository.findById(id).orElse(null);
            if (existing == null) {
                userStudyLogRepository.save(new UserStudyLog(uid, studyDate, actions, updatedAt));
            } else {
                existing.setActionsCount(Math.max(existing.getActionsCount(), actions));
                existing.setUpdatedAt(updatedAt);
                userStudyLogRepository.save(existing);
            }
        }
        streakSyncedUsers.add(uid);
    }

    @Override
    @Transactional
    public void hydrateAttempts(String uid) {
        if (isSkipped(uid) || attemptsSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchAttempts(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        if (!remote.isEmpty()) {
            List<Lesson> lessons = lessonRepository.findAllByUserIdWithArticle(uid);
            Map<String, Lesson> titleToLesson = new HashMap<>();
            for (Lesson l : lessons) {
                titleToLesson.put(l.getArticle().getTitle().trim().toLowerCase(Locale.ROOT), l);
            }

            Set<Lesson> modifiedLessons = new HashSet<>();
            for (Map<String, Object> row : remote) {
                String titleKey = str(row.get("lesson_title")).trim().toLowerCase(Locale.ROOT);
                Lesson lesson = titleToLesson.get(titleKey);
                if (lesson == null) continue;
                int round = toInt(row.get("round"), 1);
                String targetSent = str(row.get("target_sentence")).trim();
                String createdAt = normalizeIsoTimestamp(str(row.get("created_at")).trim());
                if (createdAt.isEmpty()) continue;

                boolean exists = attemptRepository.existsByLessonIdAndRoundAndTargetSentenceAndCreatedAt(
                        lesson.getId(), round, targetSent, createdAt
                );
                if (!exists) {
                    Attempt att = new Attempt();
                    att.setLesson(lesson);
                    att.setRound(round);
                    att.setUserTranslation(str(row.get("user_translation")));
                    att.setMqmErrorsJson(nonBlank(str(row.get("mqm_errors_json")), "[]"));
                    att.setScoreSummaryJson(nonBlank(str(row.get("score_summary_json")), "{}"));
                    att.setNativePolish(str(row.get("native_polish")));
                    att.setReferenceTranslation(str(row.get("reference_translation")));
                    att.setTargetSentence(targetSent);
                    att.setCreatedAt(createdAt);
                    attemptRepository.save(att);
                }
                if (round >= 2 && !"completed".equals(lesson.getStatus())) {
                    lesson.setStatus("completed");
                    modifiedLessons.add(lesson);
                } else if (round == 1 && "new".equals(lesson.getStatus())) {
                    lesson.setStatus("drafting");
                    modifiedLessons.add(lesson);
                }
            }
            if (!modifiedLessons.isEmpty()) {
                lessonRepository.saveAll(modifiedLessons);
            }
        }
        attemptsSyncedUsers.add(uid);
    }

    @Override
    @Transactional
    public void hydrateFlashcards(String uid) {
        if (isSkipped(uid) || flashcardsSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchFlashcards(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        if (!remote.isEmpty()) {
            List<Lesson> lessons = lessonRepository.findAllByUserIdWithArticle(uid);
            Map<String, Lesson> titleToLesson = new HashMap<>();
            for (Lesson l : lessons) {
                titleToLesson.put(l.getArticle().getTitle().trim().toLowerCase(Locale.ROOT), l);
            }
            Lesson fallbackLesson = null;
            String now = Instant.now().toString();
            for (Map<String, Object> row : remote) {
                String backEn = str(row.get("back_en")).trim();
                String frontVi = str(row.get("front_vi")).trim();
                if (backEn.isEmpty() || frontVi.isEmpty()) continue;

                if (!flashcardRepository.findByBackEnIgnoreCaseAndUserId(backEn, uid).isEmpty()) continue;

                String titleKey = str(row.get("lesson_title")).trim().toLowerCase(Locale.ROOT);
                Lesson targetLesson = titleToLesson.get(titleKey);
                if (targetLesson == null) {
                    if (fallbackLesson == null) {
                        fallbackLesson = getOrCreateQuickTranslateLesson(uid, now);
                    }
                    targetLesson = fallbackLesson;
                }
                boolean ankiSynced = Boolean.TRUE.equals(row.get("anki_synced")) || toInt(row.get("anki_synced"), 0) != 0;
                Flashcard f = new Flashcard();
                f.setUserId(uid);
                f.setLesson(targetLesson);
                f.setFrontVi(frontVi);
                f.setBackEn(backEn);
                f.setPos(str(row.get("pos")).trim());
                f.setNote(str(row.get("note")).trim());
                f.setAnkiSynced(ankiSynced);
                f.setCreatedAt(nonBlank(str(row.get("created_at")).trim(), now));
                flashcardRepository.save(f);
            }
        }
        flashcardsSyncedUsers.add(uid);
    }

    @Override
    @Transactional
    public void hydrateSpeakingSessions(String uid) {
        if (isSkipped(uid) || speakingSyncedUsers.contains(uid)) return;
        Map<String, String> cfg = settingsService.getSettings(uid);
        List<Map<String, Object>> remote = supabaseClient.fetchSpeakingSessions(
                cfg.getOrDefault("supabase_url", ""),
                cfg.getOrDefault("supabase_key", ""),
                uid
        );
        String now = Instant.now().toString();
        for (Map<String, Object> row : remote) {
            String sid = str(row.get("id")).trim();
            if (sid.isEmpty()) continue;
            int interval = toInt(row.get("eval_interval"), 3);
            if (interval != 3 && interval != 5 && interval != 7) interval = 3;
            int remoteTurns = toInt(row.get("turns_count"), 0);
            String remoteMessages = nonBlank(str(row.get("messages_json")), "[]");
            String remoteEvals = nonBlank(str(row.get("evaluations_json")), "[]");
            String remoteCreated = nonBlank(str(row.get("created_at")), now);
            String remoteUpdated = nonBlank(str(row.get("updated_at")), now);

            SpeakingSession session = speakingSessionRepository.findById(sid).orElse(null);
            if (session == null) {
                session = new SpeakingSession();
                session.setId(sid);
                session.setUserId(uid);
                session.setTopic(nonBlank(str(row.get("topic")), "Giao tiếp hằng ngày"));
                session.setLevel(nonBlank(str(row.get("level")), "A2-B1"));
                session.setEvalInterval(interval);
                session.setTurnsCount(remoteTurns);
                session.setMessagesJson(remoteMessages);
                session.setEvaluationsJson(remoteEvals);
                session.setCreatedAt(remoteCreated);
                session.setUpdatedAt(remoteUpdated);
            } else {
                session.setTopic(nonBlank(str(row.get("topic")), "Giao tiếp hằng ngày"));
                session.setLevel(nonBlank(str(row.get("level")), "A2-B1"));
                session.setEvalInterval(interval);
                if (remoteTurns >= session.getTurnsCount()) {
                    session.setMessagesJson(remoteMessages);
                    session.setEvaluationsJson(remoteEvals);
                }
                session.setTurnsCount(Math.max(session.getTurnsCount(), remoteTurns));
                if (remoteUpdated.compareTo(session.getUpdatedAt()) > 0) {
                    session.setUpdatedAt(remoteUpdated);
                }
            }
            speakingSessionRepository.save(session);
        }
        speakingSyncedUsers.add(uid);
    }

    @Override
    @Transactional
    public void hydrateAll(String uid) {
        hydrateStudyLogs(uid);
        hydrateAttempts(uid);
        hydrateFlashcards(uid);
        hydrateSpeakingSessions(uid);
    }

    private Lesson getOrCreateQuickTranslateLesson(String uid, String now) {
        List<Lesson> existing = lessonRepository.findQuickTranslateLessonsByUserId(uid);
        if (!existing.isEmpty()) return existing.get(0);

        Article art = new Article();
        art.setUserId(uid);
        art.setTitle("Từ vựng Dịch Nhanh (Anh ↔ Việt)");
        art.setSourceName("Dịch Nhanh");
        art.setSourceUrl("");
        art.setAuthor("DailyTranslate");
        art.setRawText("Kho từ vựng lưu từ trang Dịch Nhanh.");
        art.setWordCount(0);
        art.setCoverKey("");
        art.setCreatedAt(now);
        art = articleRepository.save(art);

        Lesson lesson = new Lesson();
        lesson.setArticle(art);
        lesson.setTopicDomain("Dịch Nhanh");
        lesson.setTopicRegister("casual");
        lesson.setStatus("completed");
        lesson.setCreatedAt(now);
        return lessonRepository.save(lesson);
    }

    private String str(Object o) {
        return o == null ? "" : String.valueOf(o);
    }

    private String nonBlank(String s, String fallback) {
        return (s == null || s.isBlank()) ? fallback : s;
    }

    private String normalizeIsoTimestamp(String ts) {
        if (ts == null || ts.isBlank()) return "";
        String norm = ts.replace(" ", "T");
        if (norm.endsWith("+00")) {
            norm = norm + ":00";
        }
        return norm;
    }

    private int toInt(Object o, int fallback) {
        if (o instanceof Number n) return n.intValue();
        try {
            return Integer.parseInt(String.valueOf(o).trim());
        } catch (Exception ignored) {
            return fallback;
        }
    }
}
