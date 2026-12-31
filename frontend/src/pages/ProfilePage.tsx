import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { AchievementItem, ProfileResponse } from "../types";

const AVATAR_EMOJIS = ["🎓", "🦊", "🐼", "🚀", "🌟", "📚", "🦉", "☕"];
const CEFR_OPTIONS = ["A2", "B1", "B2", "C1", "C2"] as const;

const CATEGORY_LABELS: Record<string, string> = {
  all: "Tất cả nhóm",
  habit: "Thói quen",
  translation: "Dịch D2R",
  reflect: "Phản tư",
  skills: "Từ vựng & Nói",
};

const RARITY_STYLES: Record<string, { badge: string; border: string; label: string }> = {
  common: {
    badge: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
    border: "border-light-outline-variant dark:border-dark-outline-variant",
    label: "Phổ thông",
  },
  rare: {
    badge: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
    border: "border-blue-500/40",
    label: "Hiếm",
  },
  epic: {
    badge: "bg-purple-500/15 text-purple-700 dark:text-purple-300",
    border: "border-purple-500/45",
    label: "Sử thi",
  },
  legendary: {
    badge: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
    border: "border-amber-500/55",
    label: "Huyền thoại",
  },
};

export function ProfilePage() {
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [formDisplayName, setFormDisplayName] = useState("");
  const [formBio, setFormBio] = useState("");
  const [formCefr, setFormCefr] = useState("B2");
  const [formMinutes, setFormMinutes] = useState(15);
  const [formEmoji, setFormEmoji] = useState("🎓");

  const [statusFilter, setStatusFilter] = useState<"all" | "unlocked" | "locked">("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const loadProfile = () => {
    setLoading(true);
    setErrorMsg(null);
    api
      .getProfile()
      .then((res) => {
        setData(res);
        setFormDisplayName(res.profile.display_name);
        setFormBio(res.profile.bio);
        setFormCefr(res.profile.target_cefr);
        setFormMinutes(res.profile.daily_goal_minutes);
        setFormEmoji(res.profile.avatar_emoji || "🎓");
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : "Không thể tải hồ sơ lúc này.");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadProfile();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await api.updateProfile({
        display_name: formDisplayName.trim(),
        bio: formBio.trim(),
        target_cefr: formCefr,
        daily_goal_minutes: formMinutes,
        avatar_emoji: formEmoji,
      });
      setData(updated);
      setEditing(false);
      setSaveToast("Đã cập nhật hồ sơ cá nhân!");
      window.setTimeout(() => setSaveToast(null), 2600);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu hồ sơ lúc này.");
    } finally {
      setSaving(false);
    }
  };

  const filteredAchievements = useMemo<AchievementItem[]>(() => {
    if (!data) return [];
    return data.achievements.filter((a) => {
      if (statusFilter === "unlocked" && !a.unlocked) return false;
      if (statusFilter === "locked" && a.unlocked) return false;
      if (categoryFilter !== "all" && a.category !== categoryFilter) return false;
      return true;
    });
  }, [data, statusFilter, categoryFilter]);

  if (loading) {
    return (
      <div className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Đang tải hồ sơ &amp; tủ huy hiệu của bạn...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl bg-light-error-container dark:bg-dark-error-container border border-light-error/30 p-gutter-xl text-center font-label text-label-lg text-light-on-error-container dark:text-dark-on-error-container">
        {errorMsg || "Không thể tải hồ sơ."}
      </div>
    );
  }

  const { profile, level_info, stats, unlocked_count, total_achievements, newly_unlocked, coach_message_vi } = data;
  const newlySet = new Set(newly_unlocked || []);

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* 1. Profile Hero Card */}
      <section className="neon-hero-panel rounded-2xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-gutter-md">
          <div className="flex items-start gap-gutter-md min-w-0">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-4xl sm:text-5xl shadow-sm shrink-0">
              <span aria-hidden="true">{profile.avatar_emoji || "🎓"}</span>
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-headline text-headline-lg-mobile sm:text-headline-md text-light-on-surface dark:text-dark-on-surface font-bold truncate">
                  {profile.display_name}
                </h1>
                <span className="px-2.5 py-0.5 rounded-full bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-label text-label-sm font-semibold">
                  Cấp {level_info.level} · {level_info.title}
                </span>
              </div>
              {profile.email && (
                <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {profile.email}
                </p>
              )}
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-2xl">
                {profile.bio || "Chưa có giới thiệu ngắn. Nhấn 'Chỉnh sửa hồ sơ' để đặt mục tiêu học tập của bạn!"}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1 font-label text-label-sm">
                <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-tertiary dark:text-dark-tertiary">
                  Mục tiêu: CEFR {profile.target_cefr}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant tabular-nums">
                  {profile.daily_goal_minutes} phút / ngày
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 tabular-nums font-semibold">
                  🏆 {unlocked_count}/{total_achievements} huy hiệu
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:border-light-primary shrink-0"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              {editing ? "close" : "edit"}
            </span>
            <span>{editing ? "Đóng chỉnh sửa" : "Chỉnh sửa hồ sơ"}</span>
          </button>
        </div>

        {/* XP Progress Bar */}
        <div className="flex flex-col gap-1.5 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          <div className="flex flex-wrap items-center justify-between gap-2 font-label text-label-sm tabular-nums">
            <span className="text-light-primary dark:text-dark-primary font-semibold">
              Tổng XP: {level_info.total_xp.toLocaleString("vi-VN")} XP
            </span>
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {level_info.current_level_xp} / {level_info.next_level_xp} XP để lên Cấp {level_info.level + 1}
            </span>
          </div>
          <div className="w-full h-3 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-light-primary to-light-tertiary dark:from-dark-primary dark:to-dark-tertiary transition-all duration-500"
              style={{ width: `${level_info.progress_pct}%` }}
            />
          </div>
        </div>

        {/* Edit Profile Inline Form */}
        {editing && (
          <form
            onSubmit={handleSaveProfile}
            className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
          >
            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Chọn biểu tượng đại diện:
              </span>
              <div className="flex flex-wrap gap-2">
                {AVATAR_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setFormEmoji(em)}
                    className={`w-10 h-10 rounded-lg text-2xl flex items-center justify-center border transition-all ${
                      formEmoji === em
                        ? "bg-light-primary/15 border-light-primary scale-105"
                        : "border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50"
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-gutter-sm">
              <div className="flex flex-col gap-1">
                <label htmlFor="prof-name" className="font-label text-label-sm">
                  Tên hiển thị
                </label>
                <input
                  id="prof-name"
                  type="text"
                  maxLength={60}
                  value={formDisplayName}
                  onChange={(e) => setFormDisplayName(e.target.value)}
                  className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="prof-cefr" className="font-label text-label-sm">
                  Mục tiêu CEFR
                </label>
                <select
                  id="prof-cefr"
                  value={formCefr}
                  onChange={(e) => setFormCefr(e.target.value)}
                  className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md"
                >
                  {CEFR_OPTIONS.map((lv) => (
                    <option key={lv} value={lv}>
                      CEFR {lv}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="prof-min" className="font-label text-label-sm">
                  Mục tiêu phút/ngày
                </label>
                <input
                  id="prof-min"
                  type="number"
                  min={5}
                  max={180}
                  value={formMinutes}
                  onChange={(e) => setFormMinutes(Number(e.target.value))}
                  className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md tabular-nums"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="prof-bio" className="font-label text-label-sm">
                Giới thiệu / Động lực học tiếng Anh
              </label>
              <input
                id="prof-bio"
                type="text"
                maxLength={240}
                value={formBio}
                onChange={(e) => setFormBio(e.target.value)}
                placeholder="Ví dụ: Dịch 15 phút mỗi sáng để giao tiếp công việc tự nhiên hơn..."
                className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-4 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-50"
              >
                {saving ? "Đang lưu..." : "Lưu hồ sơ"}
              </button>
            </div>
          </form>
        )}
      </section>

      {/* 2. Personalized Coach Message / Newly Unlocked Banner */}
      <section
        className={`rounded-xl border px-gutter-md py-3.5 flex items-center gap-3 ${
          newly_unlocked.length > 0
            ? "bg-amber-500/15 border-amber-500/40"
            : "bg-light-primary/8 dark:bg-dark-primary/12 border-light-primary/25 dark:border-dark-primary/35"
        }`}
      >
        <span
          className={`material-symbols-outlined text-headline-sm shrink-0 ${
            newly_unlocked.length > 0
              ? "text-amber-600 dark:text-amber-300"
              : "text-light-primary dark:text-dark-primary"
          }`}
          aria-hidden="true"
        >
          {newly_unlocked.length > 0 ? "celebration" : "auto_awesome"}
        </span>
        <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
          {coach_message_vi}
        </p>
      </section>

      {saveToast && (
        <div
          role="status"
          className="rounded-lg bg-emerald-500/15 border border-emerald-500/35 px-4 py-2 font-label text-label-sm text-emerald-800 dark:text-emerald-200"
        >
          ✓ {saveToast}
        </div>
      )}

      {/* 3. Progress Snapshot (6 KPI Cards) */}
      <section
        aria-label="Tổng quan tiến bộ học tập"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-sm"
      >
        {[
          { label: "Bài dịch xong", value: stats.completed_lessons, icon: "task_alt" },
          { label: "Chuỗi dài nhất", value: `${stats.longest_streak} ngày`, icon: "local_fire_department" },
          { label: "Tổng ngày học", value: stats.total_days, icon: "calendar_month" },
          { label: "Chính xác TB", value: `${stats.avg_accuracy}/100`, icon: "verified" },
          { label: "Tự lực TB", value: `${stats.avg_independence}/100`, icon: "self_improvement" },
          { label: "Lượt nói AI", value: stats.speaking_turns, icon: "record_voice_over" },
        ].map((kpi) => (
          <article
            key={kpi.label}
            className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-1"
          >
            <span className="material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary" aria-hidden="true">
              {kpi.icon}
            </span>
            <span className="font-display text-headline-sm text-light-on-surface dark:text-dark-on-surface tabular-nums font-bold">
              {kpi.value}
            </span>
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {kpi.label}
            </span>
          </article>
        ))}
      </section>

      {/* 4. Trophy Case / Achievements */}
      <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-headline-sm text-amber-500"
              style={{ fontVariationSettings: "'FILL' 1" }}
              aria-hidden="true"
            >
              military_tech
            </span>
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Tủ Huy Hiệu &amp; Thành Tựu ({unlocked_count}/{total_achievements})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-label text-label-sm">
            {(
              [
                { id: "all", label: "Tất cả" },
                { id: "unlocked", label: `Đã nhận (${unlocked_count})` },
                { id: "locked", label: `Chưa đạt (${total_achievements - unlocked_count})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setStatusFilter(chip.id)}
                className={`px-3 py-1 rounded-full border transition-colors ${
                  statusFilter === chip.id
                    ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent"
                    : "border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </header>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-light-outline-variant/60 dark:border-dark-outline-variant/60 pb-2">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setCategoryFilter(key)}
              className={`px-3 py-1 rounded-md font-label text-label-sm transition-colors ${
                categoryFilter === key
                  ? "bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-semibold"
                  : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Achievement Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-md">
          {filteredAchievements.map((ach) => {
            const rStyle = RARITY_STYLES[ach.rarity] ?? RARITY_STYLES.common;
            const pct = Math.min(
              100,
              Math.round((ach.progress_current / Math.max(1, ach.progress_target)) * 100)
            );
            const isNew = newlySet.has(ach.id);

            return (
              <article
                key={ach.id}
                className={`rounded-xl border p-gutter-md flex flex-col gap-2.5 transition-all ${
                  ach.unlocked
                    ? `bg-light-surface-container-low dark:bg-dark-surface-container-high ${rStyle.border} shadow-sm`
                    : "bg-light-surface-container-low/40 dark:bg-dark-surface-container-low/40 border-light-outline-variant/60 dark:border-dark-outline-variant/60 opacity-80"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                        ach.unlocked
                          ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                          : "bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant/60"
                      }`}
                    >
                      <span
                        className="material-symbols-outlined text-headline-sm"
                        style={ach.unlocked ? { fontVariationSettings: "'FILL' 1" } : undefined}
                        aria-hidden="true"
                      >
                        {ach.unlocked ? ach.icon : "lock"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface font-semibold leading-tight">
                        {ach.title}
                        {isNew && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] align-middle">
                            MỚI
                          </span>
                        )}
                      </h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${rStyle.badge}`}>
                          {rStyle.label}
                        </span>
                        <span className="font-mono text-[11px] text-light-primary dark:text-dark-primary tabular-nums">
                          +{ach.xp} XP
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant flex-1">
                  {ach.description}
                </p>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between font-label text-[11px] tabular-nums">
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Tiến độ: {ach.progress_current} / {ach.progress_target}
                    </span>
                    {ach.unlocked && ach.unlocked_at ? (
                      <span className="text-emerald-700 dark:text-emerald-300 font-semibold">
                        ✓ Đã nhận {ach.unlocked_at.slice(0, 10)}
                      </span>
                    ) : (
                      <span>{pct}%</span>
                    )}
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        ach.unlocked
                          ? "bg-emerald-500"
                          : "bg-light-primary/70 dark:bg-dark-primary/70"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
