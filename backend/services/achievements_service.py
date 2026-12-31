import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

ACHIEVEMENTS_CATALOG: list[dict[str, Any]] = [
    {
        "id": "first_step",
        "title": "Bước Chân Đầu Tiên",
        "description": "Hoàn thành bài dịch Việt → Anh đầu tiên theo chu trình D2R.",
        "category": "translation",
        "rarity": "common",
        "icon": "flag",
        "xp": 50,
        "metric": "completed_lessons",
        "target": 1,
    },
    {
        "id": "streak_3",
        "title": "Giữ Nhịp 3 Ngày",
        "description": "Duy trì chuỗi học tập liên tiếp 3 ngày.",
        "category": "habit",
        "rarity": "common",
        "icon": "local_fire_department",
        "xp": 100,
        "metric": "longest_streak",
        "target": 3,
    },
    {
        "id": "streak_7",
        "title": "Tuần Lễ Bền Bỉ",
        "description": "Đạt chuỗi học tập 7 ngày không đứt quãng.",
        "category": "habit",
        "rarity": "rare",
        "icon": "whatshot",
        "xp": 250,
        "metric": "longest_streak",
        "target": 7,
    },
    {
        "id": "streak_30",
        "title": "Chiến Binh 30 Ngày",
        "description": "Xây dựng thói quen học dịch 30 ngày liên tiếp.",
        "category": "habit",
        "rarity": "legendary",
        "icon": "workspace_premium",
        "xp": 600,
        "metric": "longest_streak",
        "target": 30,
    },
    {
        "id": "lessons_5",
        "title": "Người Dịch Chăm Chỉ",
        "description": "Hoàn thành 5 bài dịch theo chu trình D2R.",
        "category": "translation",
        "rarity": "common",
        "icon": "menu_book",
        "xp": 150,
        "metric": "completed_lessons",
        "target": 5,
    },
    {
        "id": "lessons_20",
        "title": "Bậc Thầy D2R",
        "description": "Hoàn thành 20 bài dịch Việt → Anh thực tế.",
        "category": "translation",
        "rarity": "epic",
        "icon": "auto_stories",
        "xp": 400,
        "metric": "completed_lessons",
        "target": 20,
    },
    {
        "id": "high_accuracy_90",
        "title": "Chính Xác Sắc Bén",
        "description": "Đạt từ 90/100 điểm Accuracy ở một lượt chấm bài.",
        "category": "translation",
        "rarity": "rare",
        "icon": "verified",
        "xp": 200,
        "metric": "best_accuracy",
        "target": 90,
    },
    {
        "id": "independent_mind",
        "title": "Tư Duy Độc Lập",
        "description": "Đạt từ 90/100 điểm Tự lực khi nộp bài dịch.",
        "category": "reflect",
        "rarity": "rare",
        "icon": "self_improvement",
        "xp": 200,
        "metric": "best_independence",
        "target": 90,
    },
    {
        "id": "first_reflection",
        "title": "Nhà Suy Ngẫm",
        "description": "Lưu ghi chú Micro-Reflection đầu tiên sau bài dịch.",
        "category": "reflect",
        "rarity": "common",
        "icon": "psychology",
        "xp": 80,
        "metric": "reflections_count",
        "target": 1,
    },
    {
        "id": "known_vocab_10",
        "title": "Tháo Dỡ Giàn Giáo",
        "description": "Đánh dấu 'Đã biết' cho 10 từ/cụm gợi ý.",
        "category": "reflect",
        "rarity": "rare",
        "icon": "layers_clear",
        "xp": 150,
        "metric": "known_vocab_count",
        "target": 10,
    },
    {
        "id": "retranslation_master",
        "title": "Vượt Qua Lỗi Cũ",
        "description": "Vượt qua ít nhất 1 mốc thử thách Dịch lại có độ trễ.",
        "category": "reflect",
        "rarity": "epic",
        "icon": "history_edu",
        "xp": 200,
        "metric": "retranslation_passed",
        "target": 1,
    },
    {
        "id": "flashcards_10",
        "title": "Người Sưu Tầm Collocation",
        "description": "Lưu 10 thẻ từ vựng vào kho ôn tập.",
        "category": "skills",
        "rarity": "common",
        "icon": "style",
        "xp": 100,
        "metric": "flashcards_count",
        "target": 10,
    },
    {
        "id": "flashcards_50",
        "title": "Kho Từ Vựng Sống",
        "description": "Xây dựng kho 50 thẻ từ vựng & collocation.",
        "category": "skills",
        "rarity": "epic",
        "icon": "library_books",
        "xp": 300,
        "metric": "flashcards_count",
        "target": 50,
    },
    {
        "id": "speaking_5",
        "title": "Tự Tin Mở Lời",
        "description": "Thực hiện 5 lượt hội thoại trong phòng Luyện Nói AI.",
        "category": "skills",
        "rarity": "rare",
        "icon": "record_voice_over",
        "xp": 180,
        "metric": "speaking_turns",
        "target": 5,
    },
]

_LEVEL_TITLES = [
    (1, "Người Khởi Hành"),
    (3, "Người Rèn Phản Xạ"),
    (5, "Thợ Dịch Lành Nghề"),
    (8, "Học Giả Song Ngữ"),
    (12, "Bậc Thầy D2R"),
]


def _compute_level_info(total_xp: int) -> dict[str, Any]:
    xp_per_level = 250
    level = max(1, (total_xp // xp_per_level) + 1)
    xp_in_level = total_xp % xp_per_level
    title = _LEVEL_TITLES[0][1]
    for min_lv, label in _LEVEL_TITLES:
        if level >= min_lv:
            title = label
    return {
        "level": level,
        "title": title,
        "total_xp": total_xp,
        "current_level_xp": xp_in_level,
        "next_level_xp": xp_per_level,
        "progress_pct": min(100, round((xp_in_level / xp_per_level) * 100)),
    }


def _compute_streaks_from_dates(studied_dates: list[str]) -> tuple[int, int]:
    if not studied_dates:
        return 0, 0
    date_objs = sorted({date.fromisoformat(d) for d in studied_dates if d})
    if not date_objs:
        return 0, 0

    longest = 1
    run = 1
    for i in range(1, len(date_objs)):
        if (date_objs[i] - date_objs[i - 1]).days == 1:
            run += 1
            longest = max(longest, run)
        else:
            run = 1

    today_vn = (datetime.now(timezone.utc) + timedelta(hours=7)).date()
    date_set = set(date_objs)
    anchor = today_vn if today_vn in date_set else (today_vn - timedelta(days=1))
    current = 0
    while anchor in date_set:
        current += 1
        anchor -= timedelta(days=1)
    return current, longest


def evaluate_profile_and_achievements(
    conn: Any, uid: str, user_info: dict[str, str] | None = None
) -> dict[str, Any]:
    scope_id = uid or "guest"
    now_iso = datetime.now(timezone.utc).isoformat()

    # Load custom profile row (if any)
    prof_row = conn.execute(
        "SELECT * FROM user_profiles WHERE user_id = ?", (scope_id,)
    ).fetchone()
    default_name = (user_info or {}).get("full_name") or ("Khách học tập" if not user_info else "Học viên")
    profile = {
        "display_name": (prof_row["display_name"] if prof_row and prof_row["display_name"] else default_name),
        "email": (user_info or {}).get("email", ""),
        "bio": prof_row["bio"] if prof_row else "",
        "target_cefr": prof_row["target_cefr"] if prof_row and prof_row["target_cefr"] else "B2",
        "daily_goal_minutes": int(prof_row["daily_goal_minutes"]) if prof_row and prof_row["daily_goal_minutes"] else 15,
        "avatar_emoji": prof_row["avatar_emoji"] if prof_row and prof_row["avatar_emoji"] else "🎓",
        "updated_at": prof_row["updated_at"] if prof_row else "",
    }

    # Aggregate real learning metrics
    completed_lessons = conn.execute(
        """
        SELECT COUNT(*) FROM lessons l
        JOIN articles a ON a.id = l.article_id
        WHERE l.status = 'completed' AND a.user_id = ? AND a.source_name != 'Dịch Nhanh'
        """,
        (uid,),
    ).fetchone()[0]

    total_lessons = conn.execute(
        """
        SELECT COUNT(*) FROM lessons l
        JOIN articles a ON a.id = l.article_id
        WHERE a.user_id = ? AND a.source_name != 'Dịch Nhanh'
        """,
        (uid,),
    ).fetchone()[0]

    r2_rows = conn.execute(
        """
        SELECT att.score_summary_json, att.independence_score
        FROM attempts att
        JOIN lessons l ON l.id = att.lesson_id
        JOIN articles a ON a.id = l.article_id
        WHERE att.round = 2 AND a.user_id = ?
        """,
        (uid,),
    ).fetchall()

    acc_scores: list[int] = []
    ind_scores: list[int] = []
    for r in r2_rows:
        try:
            sc = json.loads(r["score_summary_json"] or "{}")
            acc = sc.get("accuracy_score")
            if isinstance(acc, (int, float)):
                acc_scores.append(int(acc))
        except Exception:
            pass
        if "independence_score" in r.keys() and r["independence_score"] is not None:
            ind_scores.append(int(r["independence_score"]))

    best_accuracy = max(acc_scores) if acc_scores else 0
    avg_accuracy = round(sum(acc_scores) / len(acc_scores)) if acc_scores else 0
    best_independence = max(ind_scores) if ind_scores else 0
    avg_independence = round(sum(ind_scores) / len(ind_scores)) if ind_scores else 100

    study_rows = conn.execute(
        "SELECT study_date FROM user_study_logs WHERE user_id = ? ORDER BY study_date ASC",
        (uid,),
    ).fetchall()
    studied_dates = [r["study_date"] for r in study_rows if r["study_date"]]
    current_streak, longest_streak = _compute_streaks_from_dates(studied_dates)
    total_days = len(set(studied_dates))

    flashcards_count = conn.execute(
        """
        SELECT COUNT(*) FROM flashcards f
        JOIN lessons l ON l.id = f.lesson_id
        JOIN articles a ON a.id = l.article_id
        WHERE a.user_id = ?
        """,
        (uid,),
    ).fetchone()[0]

    reflections_count = conn.execute(
        "SELECT COUNT(*) FROM lesson_reflections WHERE user_id = ?", (uid,)
    ).fetchone()[0]

    known_vocab_count = conn.execute(
        "SELECT COUNT(*) FROM known_vocab WHERE user_id = ?", (uid,)
    ).fetchone()[0]

    retranslation_passed = conn.execute(
        "SELECT COUNT(*) FROM retranslation_queue WHERE user_id = ? AND (stage > 0 OR completed = 1)",
        (uid,),
    ).fetchone()[0]

    speaking_turns_row = conn.execute(
        "SELECT COALESCE(SUM(turns_count), 0) FROM speaking_sessions WHERE user_id = ?",
        (uid,),
    ).fetchone()
    speaking_turns = int(speaking_turns_row[0] or 0) if speaking_turns_row else 0

    metrics = {
        "completed_lessons": int(completed_lessons),
        "total_lessons": int(total_lessons),
        "current_streak": int(current_streak),
        "longest_streak": int(longest_streak),
        "total_days": int(total_days),
        "best_accuracy": int(best_accuracy),
        "avg_accuracy": int(avg_accuracy),
        "best_independence": int(best_independence),
        "avg_independence": int(avg_independence),
        "flashcards_count": int(flashcards_count),
        "reflections_count": int(reflections_count),
        "known_vocab_count": int(known_vocab_count),
        "retranslation_passed": int(retranslation_passed),
        "speaking_turns": int(speaking_turns),
    }

    # Check already unlocked achievements
    existing_rows = conn.execute(
        "SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ?",
        (scope_id,),
    ).fetchall()
    unlocked_map = {r["achievement_id"]: r["unlocked_at"] for r in existing_rows}

    newly_unlocked: list[str] = []
    achievements: list[dict[str, Any]] = []
    xp_from_achievements = 0

    for item in ACHIEVEMENTS_CATALOG:
        aid = item["id"]
        target = int(item["target"])
        current_val = int(metrics.get(item["metric"], 0))
        is_already = aid in unlocked_map
        is_met = current_val >= target

        if is_met and not is_already:
            conn.execute(
                """
                INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at)
                VALUES (?, ?, ?)
                """,
                (scope_id, aid, now_iso),
            )
            unlocked_map[aid] = now_iso
            newly_unlocked.append(aid)

        unlocked = aid in unlocked_map
        if unlocked:
            xp_from_achievements += int(item["xp"])

        achievements.append(
            {
                "id": aid,
                "title": item["title"],
                "description": item["description"],
                "category": item["category"],
                "rarity": item["rarity"],
                "icon": item["icon"],
                "xp": int(item["xp"]),
                "unlocked": unlocked,
                "unlocked_at": unlocked_map.get(aid),
                "progress_current": min(current_val, target),
                "progress_target": target,
            }
        )

    if newly_unlocked:
        conn.commit()

    base_xp = (
        completed_lessons * 40
        + total_days * 15
        + speaking_turns * 10
        + flashcards_count * 5
        + reflections_count * 20
        + known_vocab_count * 5
    )
    total_xp = xp_from_achievements + base_xp
    level_info = _compute_level_info(total_xp)
    unlocked_count = sum(1 for a in achievements if a["unlocked"])

    # Personalized encouragement message
    locked = [a for a in achievements if not a["unlocked"]]
    locked.sort(
        key=lambda a: (a["progress_current"] / max(1, a["progress_target"])),
        reverse=True,
    )
    next_badge = locked[0] if locked else None

    if newly_unlocked:
        first_new = next((a for a in achievements if a["id"] == newly_unlocked[0]), None)
        coach_msg = (
            f"Chúc mừng {profile['display_name']}! Bạn vừa mở khóa huy hiệu “{first_new['title']}” (+{first_new['xp']} XP)."
            if first_new
            else f"Tuyệt vời {profile['display_name']}! Bạn vừa mở khóa thành tựu mới."
        )
    elif next_badge:
        remaining = max(0, next_badge["progress_target"] - next_badge["progress_current"])
        coach_msg = (
            f"Bạn đã nhận {unlocked_count}/{len(achievements)} huy hiệu! "
            f"Chỉ còn {remaining} nữa là mở khóa “{next_badge['title']}” (+{next_badge['xp']} XP)."
        )
    else:
        coach_msg = f"Xuất sắc {profile['display_name']}! Bạn đã chinh phục toàn bộ {len(achievements)} huy hiệu hiện tại của DailyTranslate!"

    return {
        "profile": profile,
        "level_info": level_info,
        "stats": metrics,
        "achievements": achievements,
        "unlocked_count": unlocked_count,
        "total_achievements": len(achievements),
        "newly_unlocked": newly_unlocked,
        "coach_message_vi": coach_msg,
    }
