import { useEffect, useMemo, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { api } from "../api/client";
import { ErrorDrillPanel } from "../components/ErrorDrillPanel";
import type { AnalyticsData, ErrorPatternReport } from "../types";
import {
  handleGlowPointerMove,
  handleTiltPointerLeave,
  handleTiltPointerMove,
  spawnNeonRipple,
} from "../utils/interactiveEffects";

const BAR_EASE = [0.22, 1, 0.36, 1] as const;

type ErrorSeverityFilter = "all" | "major" | "minor";

function mapFriendlyCategory(category: string): string {
  const lower = category.toLowerCase();
  if (lower.includes("accuracy")) return "Sai / thiếu nghĩa";
  if (lower.includes("fluency") || lower.includes("style")) return "Cách chọn từ & văn phong";
  return category;
}

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorFilter, setErrorFilter] = useState<ErrorSeverityFilter>("all");
  const [patternReport, setPatternReport] = useState<ErrorPatternReport | null>(null);
  const [analyzingPatterns, setAnalyzingPatterns] = useState(false);
  const [patternErr, setPatternErr] = useState<string | null>(null);
  const reducedMotion = useReducedMotion() ?? false;

  useEffect(() => {
    api
      .getAnalytics()
      .then((res) => {
        setData(res);
        setPatternReport(res.cached_error_patterns ?? null);
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, []);

  const handleAnalyzePatterns = async () => {
    setAnalyzingPatterns(true);
    setPatternErr(null);
    try {
      const report = await api.analyzeErrorPatterns();
      setPatternReport(report);
    } catch (err) {
      setPatternErr(err instanceof Error ? err.message : "Không thể phân tích bản đồ lỗi lúc này.");
    } finally {
      setAnalyzingPatterns(false);
    }
  };

  const filteredErrors = useMemo(() => {
    if (!data) return [];
    if (errorFilter === "all") return data.recent_errors;
    return data.recent_errors.filter(
      (err) => err.severity.toLowerCase() === errorFilter
    );
  }, [data, errorFilter]);

  if (loading) {
    return (
      <div className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Đang tải thống kê học tập...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl bg-light-error-container dark:bg-dark-error-container border border-light-error/30 dark:border-dark-error/40 p-gutter-xl text-center font-label text-label-lg text-light-on-error-container dark:text-dark-on-error-container">
        Không thể tải dữ liệu thống kê lúc này.
      </div>
    );
  }

  const totalCatErrors = data.error_breakdown.accuracy + data.error_breakdown.fluency;
  const accErrPct = totalCatErrors
    ? Math.round((data.error_breakdown.accuracy / totalCatErrors) * 100)
    : 0;
  const fluErrPct = totalCatErrors ? 100 - accErrPct : 0;

  const totalSevErrors = data.error_breakdown.major + data.error_breakdown.minor;
  const majorPct = totalSevErrors
    ? Math.round((data.error_breakdown.major / totalSevErrors) * 100)
    : 0;
  const minorPct = totalSevErrors ? 100 - majorPct : 0;

  const completionPct =
    data.total_lessons > 0
      ? Math.round((data.completed_lessons / data.total_lessons) * 100)
      : 0;

  const accuracyLabel =
    data.avg_accuracy >= 85
      ? "Mức độ: Rất chính xác"
      : data.avg_accuracy >= 70
        ? "Mức độ: Khá tốt"
        : "Mức độ: Đang rèn luyện";

  const fluencyLabel =
    data.avg_fluency >= 85
      ? "Mức độ: Tự nhiên tốt"
      : data.avg_fluency >= 70
        ? "Mức độ: Ổn định"
        : "Mức độ: Đang rèn luyện";

  const barTransition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.55, ease: BAR_EASE };

  const majorCount = data.recent_errors.filter(
    (e) => e.severity.toLowerCase() === "major"
  ).length;
  const minorCount = data.recent_errors.length - majorCount;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Page Header */}
      <section
        onPointerMove={handleGlowPointerMove}
        className="neon-hero-panel glow-surface rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
      >
        <div className="relative z-10 flex items-start sm:items-center gap-gutter-md">
          <div className="animate-ornament w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-light-primary/15 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-light-primary dark:text-dark-primary shadow-md shrink-0">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              monitoring
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Thống Kê Tiến Bộ &amp; Sổ Tay Lỗi
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
              Theo dõi lộ trình hoàn thành bài dịch, độ chính xác &amp; độ tự nhiên qua Lượt 2 và các lỗi cần khắc phục.
            </p>
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
            {data.total_attempts} lượt dịch đã ghi nhận
          </span>
        </div>
      </section>

      {/* 1. KPI Overview Cards (5 Columns, 3D Tilt + Glassmorphism) */}
      <section
        aria-label="Chỉ số tổng quan"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-md items-stretch"
      >
        {/* KPI 1 */}
        <div className="perspective-card stagger-item" style={{ animationDelay: "20ms" }}>
          <article
            onPointerMove={(e) => {
              handleGlowPointerMove(e);
              handleTiltPointerMove(e, 4.5);
            }}
            onPointerLeave={handleTiltPointerLeave}
            className="tilt-card-inner glow-surface neon-glass-card h-full rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-sm"
          >
            <div className="relative z-10 flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Bài đã hoàn thành
              </span>
              <span className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
                task_alt
              </span>
            </div>
            <div className="relative z-10 flex items-baseline gap-2">
              <span className="font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {data.completed_lessons} / {data.total_lessons}
              </span>
              <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                {completionPct}%
              </span>
            </div>
            <div className="relative z-10 w-full h-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden">
              <div className="neon-bar-cyan h-full rounded-full" style={{ width: `${completionPct}%` }} />
            </div>
          </article>
        </div>

        {/* KPI 2 */}
        <div className="perspective-card stagger-item" style={{ animationDelay: "70ms" }}>
          <article
            onPointerMove={(e) => {
              handleGlowPointerMove(e);
              handleTiltPointerMove(e, 4.5);
            }}
            onPointerLeave={handleTiltPointerLeave}
            className="tilt-card-inner glow-surface neon-glass-card h-full rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-sm"
          >
            <div className="relative z-10 flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Độ chính xác trung bình
              </span>
              <span className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
                verified
              </span>
            </div>
            <div className="relative z-10 flex items-baseline gap-2">
              <span className="font-display text-headline-lg text-light-primary dark:text-dark-primary tabular-nums">
                {data.avg_accuracy}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                / 100
              </span>
            </div>
            <span className="relative z-10 self-start px-2.5 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-primary dark:text-dark-primary">
              {accuracyLabel}
            </span>
          </article>
        </div>

        {/* KPI 3 */}
        <div className="perspective-card stagger-item" style={{ animationDelay: "120ms" }}>
          <article
            onPointerMove={(e) => {
              handleGlowPointerMove(e);
              handleTiltPointerMove(e, 4.5);
            }}
            onPointerLeave={handleTiltPointerLeave}
            className="tilt-card-inner glow-surface neon-glass-card h-full rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-sm"
          >
            <div className="relative z-10 flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Độ tự nhiên trung bình
              </span>
              <span className="material-symbols-outlined text-title-lg text-light-tertiary dark:text-dark-tertiary" aria-hidden="true">
                auto_awesome
              </span>
            </div>
            <div className="relative z-10 flex items-baseline gap-2">
              <span className="font-display text-headline-lg text-light-tertiary dark:text-dark-tertiary tabular-nums">
                {data.avg_fluency}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                / 100
              </span>
            </div>
            <span className="relative z-10 self-start px-2.5 py-0.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-tertiary dark:text-dark-tertiary">
              {fluencyLabel}
            </span>
          </article>
        </div>

        {/* KPI 4 */}
        <div className="perspective-card stagger-item" style={{ animationDelay: "170ms" }}>
          <article
            onPointerMove={(e) => {
              handleGlowPointerMove(e);
              handleTiltPointerMove(e, 4.5);
            }}
            onPointerLeave={handleTiltPointerLeave}
            className="tilt-card-inner glow-surface neon-glass-card h-full rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-sm"
          >
            <div className="relative z-10 flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Thẻ &amp; Lượt dịch
              </span>
              <span className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary" aria-hidden="true">
                style
              </span>
            </div>
            <div className="relative z-10 flex items-baseline gap-2">
              <span className="font-display text-headline-lg text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {data.total_flashcards}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                thẻ đã lưu
              </span>
            </div>
            <span className="relative z-10 font-label text-label-sm text-light-secondary dark:text-dark-secondary tabular-nums">
              {data.total_attempts} lượt dịch hoàn tất
            </span>
          </article>
        </div>

        {/* KPI 5: Avg Independence */}
        <div className="perspective-card stagger-item" style={{ animationDelay: "220ms" }}>
          <article
            onPointerMove={(e) => {
              handleGlowPointerMove(e);
              handleTiltPointerMove(e, 4.5);
            }}
            onPointerLeave={handleTiltPointerLeave}
            className="tilt-card-inner glow-surface neon-glass-card h-full rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col justify-between gap-gutter-sm"
          >
            <div className="relative z-10 flex items-center justify-between">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Độ tự lực trung bình
              </span>
              <span className="material-symbols-outlined text-title-lg text-emerald-600 dark:text-emerald-400" aria-hidden="true">
                self_improvement
              </span>
            </div>
            <div className="relative z-10 flex items-baseline gap-2">
              <span className="font-display text-headline-lg text-emerald-600 dark:text-emerald-400 tabular-nums">
                {data.adaptive_scaffolding?.avg_independence ?? 100}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                / 100
              </span>
            </div>
            <span className="relative z-10 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {data.adaptive_scaffolding?.should_suggest_fade
                ? "Sẵn sàng giảm giàn giáo!"
                : "Dựa trên số gợi ý đã mở"}
            </span>
          </article>
        </div>
      </section>

      {/* Middle Row: Error Distribution + Score History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
        {/* 2. Phân tích phân bố lỗi */}
        <section className="lg:col-span-5 neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Phân bố lỗi thường gặp
            </h2>
            <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface dark:text-dark-on-surface tabular-nums">
              Tổng: {totalCatErrors} lỗi
            </span>
          </header>

          <div className="flex flex-col gap-gutter-md">
            {/* Accuracy vs Fluency */}
            <div className="xmas-bright-box rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap font-label text-label-sm">
                <span className="text-light-primary dark:text-dark-primary tabular-nums">
                  Sai/thiếu nghĩa: {accErrPct}% ({data.error_breakdown.accuracy})
                </span>
                <span className="text-light-tertiary dark:text-dark-tertiary tabular-nums">
                  Chưa tự nhiên: {fluErrPct}% ({data.error_breakdown.fluency})
                </span>
              </div>
              <div
                className="w-full h-3 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden flex"
                role="img"
                aria-label={`Sai hoặc thiếu nghĩa ${accErrPct}%, Chưa tự nhiên ${fluErrPct}%`}
              >
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${accErrPct}%` }}
                  transition={barTransition}
                  className="neon-bar-cyan h-full"
                />
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${fluErrPct}%` }}
                  transition={barTransition}
                  className="neon-bar-magenta h-full"
                />
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-balance">
                {fluErrPct >= accErrPct
                  ? "Phần lớn lỗi nằm ở cách chọn từ và văn phong tự nhiên thay vì sai nghĩa gốc."
                  : "Hãy chú ý đọc kỹ ý câu gốc để truyền tải đầy đủ nghĩa trước khi trau chuốt câu chữ."}
              </p>
            </div>

            {/* Major vs Minor */}
            <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2 flex-wrap font-label text-label-sm">
                <span className="text-light-secondary dark:text-dark-secondary tabular-nums">
                  Lỗi nặng: {majorPct}% ({data.error_breakdown.major})
                </span>
                <span className="text-light-primary dark:text-dark-primary tabular-nums">
                  Lỗi nhẹ: {minorPct}% ({data.error_breakdown.minor})
                </span>
              </div>
              <div
                className="w-full h-3 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden flex"
                role="img"
                aria-label={`Lỗi nặng ${majorPct}%, Lỗi nhẹ ${minorPct}%`}
              >
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${majorPct}%` }}
                  transition={barTransition}
                  className="bg-light-secondary dark:bg-dark-secondary h-full"
                />
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${minorPct}%` }}
                  transition={barTransition}
                  className="neon-bar-cyan h-full"
                />
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-balance">
                Tỷ lệ lỗi nặng giảm rõ rệt khi bạn tự rà lại bản dịch qua Lượt 2.
              </p>
            </div>
          </div>
        </section>

        {/* 3. Lịch sử điểm số Lượt 2 gần đây */}
        <section className="lg:col-span-7 neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Lịch sử điểm số Lượt 2 gần đây
            </h2>
            <div className="flex items-center gap-4 font-label text-label-sm">
              <span className="inline-flex items-center gap-1.5 text-light-primary dark:text-dark-primary">
                <span className="w-2.5 h-2.5 rounded-full bg-light-primary dark:bg-dark-primary" />
                Độ chính xác
              </span>
              <span className="inline-flex items-center gap-1.5 text-light-tertiary dark:text-dark-tertiary">
                <span className="w-2.5 h-2.5 rounded-full bg-light-tertiary dark:bg-dark-tertiary" />
                Độ tự nhiên
              </span>
            </div>
          </header>

          {data.score_history.length === 0 ? (
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Chưa có bài hoàn thành nào. Hãy nộp một bài dịch để xem biểu đồ tiến bộ của bạn!
            </p>
          ) : (
            <div className="flex flex-col gap-gutter-sm">
              {data.score_history.map((item, idx) => (
                <div
                  key={item.attempt_id}
                  className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2 font-label text-label-sm">
                    <span className="text-light-on-surface dark:text-dark-on-surface font-semibold truncate">
                      {item.lesson_title}
                    </span>
                    <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
                      Chính xác {item.accuracy_score} · Tự nhiên {item.fluency_score}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="h-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden">
                      <motion.div
                        initial={reducedMotion ? false : { width: "0%" }}
                        animate={{ width: `${item.accuracy_score}%` }}
                        transition={
                          reducedMotion
                            ? { duration: 0 }
                            : { duration: 0.5, ease: BAR_EASE, delay: idx * 0.04 }
                        }
                        className="neon-bar-cyan h-full rounded-full"
                      />
                    </div>
                    <div className="h-2 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container overflow-hidden">
                      <motion.div
                        initial={reducedMotion ? false : { width: "0%" }}
                        animate={{ width: `${item.fluency_score}%` }}
                        transition={
                          reducedMotion
                            ? { duration: 0 }
                            : { duration: 0.5, ease: BAR_EASE, delay: idx * 0.04 + 0.05 }
                        }
                        className="neon-bar-magenta h-full rounded-full"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 4. Sổ tay lỗi gần đây */}
      <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary" aria-hidden="true">
              menu_book
            </span>
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Sổ tay lỗi gần đây
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc mức độ lỗi">
            {(
              [
                { id: "all", label: `Tất cả (${data.recent_errors.length})` },
                { id: "major", label: `Lỗi nặng (${majorCount})` },
                { id: "minor", label: `Lỗi nhẹ (${minorCount})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  setErrorFilter(chip.id);
                }}
                className={`ripple-host px-3 py-1 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                  errorFilter === chip.id
                    ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                    : "bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </header>

        {filteredErrors.length === 0 ? (
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            {data.recent_errors.length === 0
              ? "Chưa có lỗi nào được ghi nhận. Khi bạn nộp bài dịch, các điểm cần chú ý sẽ tự động lưu vào sổ tay này."
              : "Không có lỗi nào thuộc nhóm bộ lọc này."}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            {filteredErrors.map((err, i) => {
              const isMajor = err.severity.toLowerCase() === "major";
              return (
                <article
                  key={i}
                  className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-sm ${
                        isMajor
                          ? "text-light-secondary dark:text-dark-secondary"
                          : "text-light-tertiary dark:text-dark-tertiary"
                      }`}
                    >
                      {isMajor ? "Lỗi nặng" : "Lỗi nhẹ"}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary">
                      {mapFriendlyCategory(err.category)}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      • {err.lesson_title}
                    </span>
                  </div>
                  <div className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    “{err.span_error}”
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    {err.hint_to_fix}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 4. Fossilized Error Patterns & Targeted Drills */}
      <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
              <span
                className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary"
                aria-hidden="true"
              >
                hub
              </span>
              <span>Bản đồ Lỗi Hóa Thạch (Lỗi lặp lại)</span>
            </h2>
            <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              AI gom cụm các lỗi bạn mắc lặp đi lặp lại thành quy tắc sửa nhanh &amp; bài Drill vá lỗ hổng.
            </p>
          </div>
          <button
            type="button"
            disabled={analyzingPatterns}
            onClick={handleAnalyzePatterns}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm shadow-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              {analyzingPatterns ? "hourglass_top" : "auto_fix_high"}
            </span>
            <span>
              {analyzingPatterns
                ? "Đang phân tích..."
                : patternReport
                  ? "Cập nhật phân tích lỗi"
                  : "Phân tích lỗi lặp lại"}
            </span>
          </button>
        </header>

        {patternErr && (
          <p className="font-label text-label-sm text-light-error dark:text-dark-error">{patternErr}</p>
        )}

        {patternReport ? (
          <div className="flex flex-col gap-gutter-md">
            <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-high px-4 py-3 border border-light-outline-variant dark:border-dark-outline-variant flex flex-wrap items-center justify-between gap-2">
              <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                {patternReport.summary_vi}
              </p>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Đã phân tích {patternReport.analyzed_error_count} lỗi
              </span>
            </div>

            {patternReport.patterns.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                {patternReport.patterns.map((pat) => (
                  <article
                    key={pat.id}
                    className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                        {pat.title_vi}
                      </h3>
                      <span className="px-2.5 py-0.5 rounded-full bg-light-secondary/15 dark:bg-dark-secondary/20 text-light-secondary dark:text-dark-secondary font-label text-label-sm tabular-nums shrink-0">
                        ×{pat.count}
                      </span>
                    </div>
                    <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {pat.explanation_vi}
                    </p>
                    <p className="font-body text-label-sm text-light-primary dark:text-dark-primary bg-light-surface-container-lowest dark:bg-dark-surface-container px-3 py-1.5 rounded-md border border-light-primary/25">
                      <strong>Quy tắc nhớ nhanh:</strong> {pat.fix_rule_vi}
                    </p>
                    {pat.examples?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {pat.examples.map((ex, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container font-mono text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          >
                            “{ex}”
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </div>
        ) : (
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant italic">
            Chưa có bản đồ lỗi. Bấm <strong>“Phân tích lỗi lặp lại”</strong> để gom cụm các lỗi MQM từ lịch sử bài dịch của bạn.
          </p>
        )}

        <ErrorDrillPanel
          patterns={patternReport?.patterns ?? []}
          onCompleted={() => {
            api
              .getAnalytics()
              .then((res) => setData(res))
              .catch(() => {});
          }}
        />
      </section>

      {/* 5. Recent Reflections Journal */}
      {data.recent_reflections && data.recent_reflections.length > 0 && (
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
            <span
              className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary"
              aria-hidden="true"
            >
              psychology
            </span>
            <span>Nhật ký Suy ngẫm (Reflections)</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
            {data.recent_reflections.map((refl) => (
              <article
                key={refl.id}
                className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-1.5"
              >
                <div className="flex items-center justify-between gap-2 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  <span className="truncate font-semibold text-light-on-surface dark:text-dark-on-surface">
                    {refl.lesson_title || `Bài #${refl.lesson_id}`}
                  </span>
                  <span className="tabular-nums shrink-0">
                    {refl.created_at.slice(0, 10)}
                  </span>
                </div>
                {refl.selected_errors.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {refl.selected_errors.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-full bg-light-secondary/15 dark:bg-dark-secondary/20 text-light-secondary dark:text-dark-secondary font-label text-label-sm"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                {refl.note && (
                  <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    “{refl.note}”
                  </p>
                )}
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
