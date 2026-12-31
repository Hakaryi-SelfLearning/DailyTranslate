package com.dailytranslate.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;

@Service
public class AchievementsService {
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

    private final JdbcTemplate jdbc;
    private final StudyLogService studyLogService;
    private final ObjectMapper mapper;

    public AchievementsService(JdbcTemplate jdbc, StudyLogService studyLogService, ObjectMapper mapper) {
        this.jdbc = jdbc;
        this.studyLogService = studyLogService;
        this.mapper = mapper;
    }

    public Map<String, Object> evaluateProfile(String uid, Map<String, String> userInfo) {
        String scope = (uid == null || uid.isEmpty()) ? "guest" : uid;
        String now = Instant.now().toString();

        List<Map<String, Object>> profRows = jdbc.queryForList("SELECT * FROM user_profiles WHERE user_id = ?", scope);
        Map<String, Object> p = profRows.isEmpty() ? null : profRows.get(0);
        String defaultName = userInfo != null && !userInfo.getOrDefault("full_name", "").isBlank()
                ? userInfo.get("full_name") : "Khách học tập";
        Map<String, Object> profile = new LinkedHashMap<>();
        profile.put("display_name", p != null && !String.valueOf(p.get("display_name")).isBlank() ? p.get("display_name") : defaultName);
        profile.put("email", userInfo != null ? userInfo.getOrDefault("email", "") : "");
        profile.put("bio", p != null ? String.valueOf(p.get("bio")) : "");
        profile.put("target_cefr", p != null && !String.valueOf(p.get("target_cefr")).isBlank() ? p.get("target_cefr") : "B2");
        profile.put("daily_goal_minutes", p != null && p.get("daily_goal_minutes") != null ? ((Number) p.get("daily_goal_minutes")).intValue() : 15);
        profile.put("avatar_emoji", p != null && !String.valueOf(p.get("avatar_emoji")).isBlank() ? p.get("avatar_emoji") : "🎓");
        profile.put("updated_at", p != null ? String.valueOf(p.get("updated_at")) : "");

        int completedLessons = count("SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE l.status = 'completed' AND a.user_id = ? AND a.source_name != 'Dịch Nhanh'", uid);
        int totalLessons = count("SELECT COUNT(*) FROM lessons l JOIN articles a ON a.id = l.article_id WHERE a.user_id = ? AND a.source_name != 'Dịch Nhanh'", uid);
        int flashcardsCount = count("SELECT COUNT(*) FROM flashcards f JOIN lessons l ON l.id = f.lesson_id JOIN articles a ON a.id = l.article_id WHERE a.user_id = ?", uid);
        int reflectionsCount = count("SELECT COUNT(*) FROM lesson_reflections WHERE user_id = ?", uid);
        int knownVocabCount = count("SELECT COUNT(*) FROM known_vocab WHERE user_id = ?", uid);
        int retranslationPassed = count("SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND (stage > 0 OR completed = 1)", uid);
        int speakingTurns = count("SELECT COALESCE(SUM(turns_count), 0) FROM speaking_sessions WHERE user_id = ?", uid);

        List<Map<String, Object>> r2Rows = jdbc.queryForList(
                "SELECT att.score_summary_json, att.independence_score FROM attempts att JOIN lessons l ON l.id = att.lesson_id JOIN articles a ON a.id = l.article_id WHERE att.round = 2 AND a.user_id = ?",
                uid
        );
        int bestAcc = 0, sumAcc = 0, cntAcc = 0, bestInd = 0, sumInd = 0, cntInd = 0;
        for (Map<String, Object> r : r2Rows) {
            try {
                JsonNode sc = mapper.readTree(String.valueOf(r.getOrDefault("score_summary_json", "{}")));
                if (sc.has("accuracy_score") && sc.get("accuracy_score").isNumber()) {
                    int acc = sc.get("accuracy_score").asInt();
                    bestAcc = Math.max(bestAcc, acc);
                    sumAcc += acc;
                    cntAcc++;
                }
            } catch (Exception ignored) {}
            if (r.get("independence_score") instanceof Number num) {
                int ind = num.intValue();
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
        jdbc.query("SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ?", rs -> {
            unlockedMap.put(rs.getString("achievement_id"), rs.getString("unlocked_at"));
        }, scope);

        List<String> newlyUnlocked = new ArrayList<>();
        List<Map<String, Object>> achievements = new ArrayList<>();
        int achXp = 0;

        for (BadgeDef b : CATALOG) {
            int curVal = stats.getOrDefault(b.metric(), 0);
            if (curVal >= b.target() && !unlockedMap.containsKey(b.id())) {
                jdbc.update("INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)", scope, b.id(), now);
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

    private int count(String sql, String uid) {
        Integer n = jdbc.queryForObject(sql, Integer.class, uid);
        return n == null ? 0 : n;
    }
}
