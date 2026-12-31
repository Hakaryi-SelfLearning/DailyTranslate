package com.dailytranslate.analytics.service.impl;

import com.dailytranslate.analytics.entity.UserAchievement;
import com.dailytranslate.analytics.entity.UserProfile;
import com.dailytranslate.analytics.repository.RetranslationQueueRepository;
import com.dailytranslate.analytics.repository.UserAchievementRepository;
import com.dailytranslate.analytics.repository.UserProfileRepository;
import com.dailytranslate.analytics.service.AchievementsService;
import com.dailytranslate.analytics.service.StudyLogService;
import com.dailytranslate.flashcard.repository.FlashcardRepository;
import com.dailytranslate.flashcard.repository.KnownVocabRepository;
import com.dailytranslate.lesson.entity.Attempt;
import com.dailytranslate.lesson.repository.AttemptRepository;
import com.dailytranslate.lesson.repository.LessonReflectionRepository;
import com.dailytranslate.lesson.repository.LessonRepository;
import com.dailytranslate.speaking.repository.SpeakingSessionRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.*;

@Service
public class AchievementsServiceImpl implements AchievementsService {
    private record BadgeDef(String id, String title, String description, String category, String rarity, String icon, int xp, String metric, int target) {}

    private static final List<BadgeDef> CATALOG = List.of(
            new BadgeDef("first_step", "Bước Chân Đầu Tiên", "Hoàn thành bài dịch Việt → Anh đầu tiên theo chu trình D2R.", "translation", "common", "flag", 50, "completed_lessons", 1),
            new BadgeDef("streak_3", "Giữ Nhịp 3 Ngày", "Duy trì chuỗi học tập liên tiếp 3 ngày.", "habit", "common", "local_fire_department", 100, "longest_streak", 3),
            new BadgeDef("streak_7", "Tuần Lễ Bền Bỉ", "Đạt chuỗi học tập 7 ngày không đứt quãng.", "habit", "rare", "whatshot", 250, "longest_streak", 7),
            new BadgeDef("streak_30", "Chiến Binh 30 Ngày", "Xây dựng thói quen học dịch 30 ngày liên tiếp.", "habit", "legendary", "workspace_premium", 600, "longest_streak", 30),
            new BadgeDef("lessons_5", "Người Dịch Chăm Chỉ", "Hoàn thành 5 bài dịch theo chu trình D2R.", "translation", "common", "menu_book", 150, "completed_lessons", 5),
            new BadgeDef("lessons_20", "Bậc Thầy D2R", "Hoàn thành 20 bài dịch Việt → Anh thực tế.", "translation", "epic", "auto_stories", 400, "completed_lessons", 20),
            new BadgeDef("high_accuracy_90", "Chính Xác Sắc Bén", "Đạt từ 90/100 điểm Accuracy ở một lượt chấm bài.", "translation", "rare", "verified", 200, "best_accuracy", 90),
            new BadgeDef("independent_mind", "Tư Duy Độc Lập", "Đạt từ 90/100 điểm Tự lực khi nộp bài dịch.", "reflect", "rare", "self_improvement", 200, "best_independence", 90),
            new BadgeDef("first_reflection", "Nhà Suy Ngẫm", "Lưu ghi chú Micro-Reflection đầu tiên sau bài dịch.", "reflect", "common", "psychology", 80, "reflections_count", 1),
            new BadgeDef("known_vocab_10", "Tháo Dỡ Giàn Giáo", "Đánh dấu 'Đã biết' cho 10 từ/cụm gợi ý.", "reflect", "rare", "layers_clear", 150, "known_vocab_count", 10),
            new BadgeDef("retranslation_master", "Vượt Qua Lỗi Cũ", "Vượt qua ít nhất 1 mốc thử thách Dịch lại có độ trễ.", "reflect", "epic", "history_edu", 200, "retranslation_passed", 1),
            new BadgeDef("flashcards_10", "Người Sưu Tầm Collocation", "Lưu 10 thẻ từ vựng vào kho ôn tập.", "skills", "common", "style", 100, "flashcards_count", 10),
            new BadgeDef("flashcards_50", "Kho Từ Vựng Sống", "Xây dựng kho 50 thẻ từ vựng & collocation.", "skills", "epic", "library_books", 300, "flashcards_count", 50),
            new BadgeDef("speaking_5", "Tự Tin Mở Lời", "Thực hiện 5 lượt hội thoại trong phòng Luyện Nói AI.", "skills", "rare", "record_voice_over", 180, "speaking_turns", 5)
    );

    private final UserProfileRepository userProfileRepository;
    private final UserAchievementRepository userAchievementRepository;
    private final LessonRepository lessonRepository;
    private final FlashcardRepository flashcardRepository;
    private final LessonReflectionRepository reflectionRepository;
    private final KnownVocabRepository knownVocabRepository;
    private final RetranslationQueueRepository retranslationQueueRepository;
    private final SpeakingSessionRepository speakingSessionRepository;
    private final AttemptRepository attemptRepository;
    private final StudyLogService studyLogService;
    private final ObjectMapper mapper;

    public AchievementsServiceImpl(
            UserProfileRepository userProfileRepository,
            UserAchievementRepository userAchievementRepository,
            LessonRepository lessonRepository,
            FlashcardRepository flashcardRepository,
            LessonReflectionRepository reflectionRepository,
            KnownVocabRepository knownVocabRepository,
            RetranslationQueueRepository retranslationQueueRepository,
            SpeakingSessionRepository speakingSessionRepository,
            AttemptRepository attemptRepository,
            StudyLogService studyLogService,
            ObjectMapper mapper
    ) {
        this.userProfileRepository = userProfileRepository;
        this.userAchievementRepository = userAchievementRepository;
        this.lessonRepository = lessonRepository;
        this.flashcardRepository = flashcardRepository;
        this.reflectionRepository = reflectionRepository;
        this.knownVocabRepository = knownVocabRepository;
        this.retranslationQueueRepository = retranslationQueueRepository;
        this.speakingSessionRepository = speakingSessionRepository;
        this.attemptRepository = attemptRepository;
        this.studyLogService = studyLogService;
        this.mapper = mapper;
    }

    @Override
    @Transactional
    public Map<String, Object> evaluateProfile(String uid, Map<String, String> userInfo) {
        String scope = (uid == null || uid.isEmpty()) ? "guest" : uid;
        String now = Instant.now().toString();

        UserProfile p = userProfileRepository.findById(scope).orElse(null);
        String defaultName = userInfo != null && !userInfo.getOrDefault("full_name", "").isBlank()
                ? userInfo.get("full_name") : "Khách học tập";
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("display_name", p != null && !p.getDisplayName().isBlank() ? p.getDisplayName() : defaultName);
        profile.put("email", userInfo != null ? userInfo.getOrDefault("email", "") : "");
        profile.put("bio", p != null ? p.getBio() : "");
        profile.put("target_cefr", p != null && !p.getTargetCefr().isBlank() ? p.getTargetCefr() : "B2");
        profile.put("daily_goal_minutes", p != null ? p.getDailyGoalMinutes() : 15);
        profile.put("avatar_emoji", p != null && !p.getAvatarEmoji().isBlank() ? p.getAvatarEmoji() : "🎓");
        profile.put("updated_at", p != null ? p.getUpdatedAt() : "");

        int completedLessons = (int) lessonRepository.countByStatusAndArticleUserIdAndArticleSourceNameNot("completed", uid, "Dịch Nhanh");
        int totalLessons = (int) lessonRepository.countByArticleUserIdAndArticleSourceNameNot(uid, "Dịch Nhanh");
        int flashcardsCount = (int) flashcardRepository.countByLessonArticleUserId(uid);
        int reflectionsCount = (int) reflectionRepository.countByUserId(uid);
        int knownVocabCount = (int) knownVocabRepository.countByUserId(uid);
        int retranslationPassed = (int) retranslationQueueRepository.countByUserIdAndStageGreaterThanOrUserIdAndCompletedTrue(uid, 0, uid);
        int speakingTurns = (int) speakingSessionRepository.sumTurnsByUserId(uid);

        List<Attempt> r2Rows = attemptRepository.findRound2ByUserId(uid);
        int bestAcc = 0, sumAcc = 0, cntAcc = 0, bestInd = 0, sumInd = 0, cntInd = 0;
        for (Attempt r : r2Rows) {
            try {
                JsonNode sc = mapper.readTree(r.getScoreSummaryJson() == null ? "{}" : r.getScoreSummaryJson());
                if (sc.has("accuracy_score") && sc.get("accuracy_score").isNumber()) {
                    int acc = sc.get("accuracy_score").asInt();
                    bestAcc = Math.max(bestAcc, acc);
                    sumAcc += acc;
                    cntAcc++;
                }
            } catch (Exception ignored) {}
            if (r.getIndependenceScore() != null) {
                int ind = r.getIndependenceScore();
                bestInd = Math.max(bestInd, ind);
                sumInd += ind;
                cntInd++;
            }
        }

        Map<String, Object> streak = studyLogService.computeStreak(uid);
        int currentStreak = (Integer) streak.get("current_streak");
        int longestStreak = (Integer) streak.get("longest_streak");
        int totalDays = (Integer) streak.get("total_days");

        Map<String, Integer> stats = new LinkedHashMap<>();
        stats.put("completed_lessons", completedLessons);
        stats.put("total_lessons", totalLessons);
        stats.put("current_streak", currentStreak);
        stats.put("longest_streak", longestStreak);
        stats.put("total_days", totalDays);
        stats.put("best_accuracy", bestAcc);
        stats.put("avg_accuracy", cntAcc > 0 ? Math.round((float) sumAcc / cntAcc) : 0);
        stats.put("best_independence", bestInd);
        stats.put("avg_independence", cntInd > 0 ? Math.round((float) sumInd / cntInd) : 100);
        stats.put("flashcards_count", flashcardsCount);
        stats.put("reflections_count", reflectionsCount);
        stats.put("known_vocab_count", knownVocabCount);
        stats.put("retranslation_passed", retranslationPassed);
        stats.put("speaking_turns", speakingTurns);

        Map<String, String> unlockedMap = new HashMap<>();
        for (UserAchievement ua : userAchievementRepository.findByUserId(scope)) {
            unlockedMap.put(ua.getAchievementId(), ua.getUnlockedAt());
        }

        List<String> newlyUnlocked = new ArrayList<>();
        List<Map<String, Object>> achievements = new ArrayList<>();
        int achXp = 0;

        for (BadgeDef b : CATALOG) {
            int curVal = stats.getOrDefault(b.metric(), 0);
            if (curVal >= b.target() && !unlockedMap.containsKey(b.id())) {
                userAchievementRepository.save(new UserAchievement(scope, b.id(), now));
                unlockedMap.put(b.id(), now);
                newlyUnlocked.add(b.id());
            }
            boolean unlocked = unlockedMap.containsKey(b.id());
            if (unlocked) achXp += b.xp();
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", b.id());
            item.put("title", b.title());
            item.put("description", b.description());
            item.put("category", b.category());
            item.put("rarity", b.rarity());
            item.put("icon", b.icon());
            item.put("xp", b.xp());
            item.put("unlocked", unlocked);
            item.put("unlocked_at", unlockedMap.get(b.id()));
            item.put("progress_current", Math.min(curVal, b.target()));
            item.put("progress_target", b.target());
            achievements.add(item);
        }

        int totalXp = achXp + completedLessons * 40 + totalDays * 15 + speakingTurns * 10 + flashcardsCount * 5 + reflectionsCount * 20 + knownVocabCount * 5;
        int level = (totalXp / 250) + 1;
        String title = level >= 12 ? "Bậc Thầy D2R" : level >= 8 ? "Học Giả Song Ngữ" : level >= 5 ? "Thợ Dịch Lành Nghề" : level >= 3 ? "Người Rèn Phản Xạ" : "Người Khởi Hành";
        Map<String, Object> levelInfo = Map.of(
                "level", level,
                "title", title,
                "total_xp", totalXp,
                "current_level_xp", totalXp % 250,
                "next_level_xp", 250,
                "progress_pct", Math.min(100, Math.round(((totalXp % 250) / 250f) * 100))
        );

        int unlockedCount = (int) achievements.stream().filter(a -> Boolean.TRUE.equals(a.get("unlocked"))).count();
        String coachMsg;
        if (!newlyUnlocked.isEmpty()) {
            String firstId = newlyUnlocked.get(0);
            BadgeDef first = CATALOG.stream().filter(b -> b.id().equals(firstId)).findFirst().orElse(CATALOG.get(0));
            coachMsg = "Chúc mừng " + profile.get("display_name") + "! Bạn vừa mở khóa huy hiệu “" + first.title() + "” (+" + first.xp() + " XP).";
        } else {
            coachMsg = "Bạn đã mở khóa " + unlockedCount + "/" + CATALOG.size() + " huy hiệu. Tiếp tục giữ nhịp luyện tập mỗi ngày nhé!";
        }

        return Map.of(
                "profile", profile,
                "level_info", levelInfo,
                "stats", stats,
                "achievements", achievements,
                "unlocked_count", unlockedCount,
                "total_achievements", CATALOG.size(),
                "newly_unlocked", newlyUnlocked,
                "coach_message_vi", coachMsg
        );
    }
}
