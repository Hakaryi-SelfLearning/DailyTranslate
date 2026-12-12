import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useAnimationControls,
  useReducedMotion,
} from "motion/react";
import { playStampSound } from "../audio/stampSound";
import type { Theme } from "../hooks/useTheme";
import type { StreakInfo } from "../types";
import { spawnNeonRipple } from "../utils/interactiveEffects";

interface StreakCalendarDialogProps {
  open: boolean;
  onClose: () => void;
  streak: StreakInfo | null;
  onCheckinToday: () => Promise<void>;
  theme?: Theme;
}

const STAMP_SEEN_PREFIX = "dt_stamp_seen_";
const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

function hasSeenStamp(day: string): boolean {
  try {
    return localStorage.getItem(STAMP_SEEN_PREFIX + day) === "1";
  } catch {
    return true;
  }
}

function markStampSeen(day: string): void {
  try {
    localStorage.setItem(STAMP_SEEN_PREFIX + day, "1");
  } catch {
    // ignore
  }
}

function formatIsoDate(year: number, monthZeroIdx: number, day: number): string {
  const m = String(monthZeroIdx + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${year}-${m}-${d}`;
}

function getTriggerOffset(): { x: number; y: number } {
  if (typeof document === "undefined") return { x: 0, y: -220 };
  const el = document.querySelector<HTMLElement>("[data-streak-trigger]");
  if (!el) return { x: 0, y: -220 };
  const r = el.getBoundingClientRect();
  return {
    x: r.left + r.width / 2 - window.innerWidth / 2,
    y: r.top + r.height / 2 - window.innerHeight / 2,
  };
}

interface DayCellInfo {
  day: number;
  iso: string;
  isToday: boolean;
  isStudied: boolean;
  isFuture: boolean;
}

export function StreakCalendarDialog({
  open,
  onClose,
  streak,
  onCheckinToday,
  theme: _theme,
}: StreakCalendarDialogProps) {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [checkingIn, setCheckingIn] = useState(false);
  const [justCheckedIn, setJustCheckedIn] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<DayCellInfo | null>(null);
  const [monthDir, setMonthDir] = useState<1 | -1>(1);
  const shakeControls = useAnimationControls();
  const modalRef = useRef<HTMLElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);

  const todayStr = streak?.today ?? new Date().toISOString().slice(0, 10);
  const todayDate = useMemo(() => new Date(todayStr + "T00:00:00"), [todayStr]);

  const [viewYear, setViewYear] = useState(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayDate.getMonth());

  const triggerOffset = useMemo(
    () => (open ? getTriggerOffset() : { x: 0, y: -220 }),
    [open]
  );

  // Reset month view when dialog opens
  useEffect(() => {
    if (!open) {
      setHoveredCell(null);
      setJustCheckedIn(false);
      return;
    }
    setViewYear(todayDate.getFullYear());
    setViewMonth(todayDate.getMonth());
  }, [open, todayDate]);

  // Escape to close + return focus to trigger
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.querySelector<HTMLElement>("[data-streak-trigger]")?.focus();
    };
  }, [open, onClose]);

  const viewingTodayMonth =
    viewYear === todayDate.getFullYear() && viewMonth === todayDate.getMonth();

  // Trigger subtle celebration stamp once per new studied day when opening
  useEffect(() => {
    if (!open || !streak?.studied_today || hasSeenStamp(todayStr) || !viewingTodayMonth) return;
    markStampSeen(todayStr);
    setJustCheckedIn(true);
    playStampSound(0.42);
    if (!prefersReducedMotion) {
      void shakeControls.start({
        x: [0, -3, 3, -2, 1, 0],
        y: [0, 2, -1, 1, 0, 0],
        transition: { duration: 0.34, ease: "easeOut" },
      });
    }
  }, [open, streak?.studied_today, todayStr, viewingTodayMonth, prefersReducedMotion, shakeControls]);

  const studiedSet = useMemo(
    () => new Set(streak?.studied_dates ?? []),
    [streak?.studied_dates]
  );

  const { leadingEmptyCount, dayCells, studiedInMonth } = useMemo(() => {
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const firstDayRaw = new Date(viewYear, viewMonth, 1).getDay();
    const offset = (firstDayRaw + 6) % 7; // Monday-first
    const cells: DayCellInfo[] = [];
    let count = 0;

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = formatIsoDate(viewYear, viewMonth, day);
      const isToday = iso === todayStr;
      const isStudied = studiedSet.has(iso);
      const isFuture = iso > todayStr;
      if (isStudied) count += 1;
      cells.push({ day, iso, isToday, isStudied, isFuture });
    }

    return {
      leadingEmptyCount: offset,
      dayCells: cells,
      studiedInMonth: count,
    };
  }, [viewYear, viewMonth, studiedSet, todayStr]);

  const monthProgressPct =
    dayCells.length > 0 ? Math.min(100, Math.round((studiedInMonth / dayCells.length) * 100)) : 0;

  const handlePrevMonth = (e: React.MouseEvent<HTMLButtonElement>) => {
    spawnNeonRipple(e);
    setMonthDir(-1);
    setHoveredCell(null);
    setViewMonth((m) => {
      if (m === 0) {
        setViewYear((y) => y - 1);
        return 11;
      }
      return m - 1;
    });
  };

  const handleNextMonth = (e: React.MouseEvent<HTMLButtonElement>) => {
    spawnNeonRipple(e);
    setMonthDir(1);
    setHoveredCell(null);
    setViewMonth((m) => {
      if (m === 11) {
        setViewYear((y) => y + 1);
        return 0;
      }
      return m + 1;
    });
  };

  const handleCheckin = async (e: React.MouseEvent<HTMLButtonElement>) => {
    spawnNeonRipple(e);
    if (checkingIn || streak?.studied_today) return;
    setCheckingIn(true);
    try {
      if (!viewingTodayMonth) {
        setViewYear(todayDate.getFullYear());
        setViewMonth(todayDate.getMonth());
      }
      await onCheckinToday();
      markStampSeen(todayStr);
      setJustCheckedIn(true);
      playStampSound(0.45);
      if (!prefersReducedMotion) {
        void shakeControls.start({
          x: [0, -3, 3, -2, 1, 0],
          y: [0, 2, -1, 1, 0, 0],
          transition: { duration: 0.34, ease: "easeOut" },
        });
      }
    } finally {
      setCheckingIn(false);
    }
  };

  const handleModalMouseMove = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const modal = modalRef.current;
      if (!modal) return;
      const rect = modal.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      if (haloRef.current) {
        haloRef.current.style.setProperty("--mouse-x", `${x}px`);
        haloRef.current.style.setProperty("--mouse-y", `${y}px`);
      }

      if (prefersReducedMotion) return;
      const centerX = rect.width / 2;
      const centerY = rect.height / 2;
      const rotateX = ((y - centerY) / centerY) * -3.2;
      const rotateY = ((x - centerX) / centerX) * 3.2;
      modal.style.transform = `perspective(1000px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg)`;
    },
    [prefersReducedMotion]
  );

  const handleModalMouseLeave = useCallback(() => {
    if (modalRef.current) {
      modalRef.current.style.transform = "perspective(1000px) rotateX(0deg) rotateY(0deg)";
    }
  }, []);

  const hoverStatusText = useMemo(() => {
    if (!hoveredCell) {
      return "Rê chuột lên từng ngày để xem trạng thái hoặc bấm điểm danh hôm nay.";
    }
    const dateLabel = `${hoveredCell.day}/${viewMonth + 1}/${viewYear}`;
    if (hoveredCell.isToday && hoveredCell.isStudied) {
      return `${dateLabel} (Hôm nay) • Đã hoàn thành điểm danh!`;
    }
    if (hoveredCell.isToday) {
      return `${dateLabel} (Hôm nay) • Chưa điểm danh — hãy bấm nút bên dưới nhé!`;
    }
    if (hoveredCell.isStudied) {
      return `${dateLabel} • Đã hoàn thành bài học`;
    }
    if (hoveredCell.isFuture) {
      return `${dateLabel} • Ngày sắp tới`;
    }
    return `${dateLabel} • Chưa ghi nhận hoạt động`;
  }, [hoveredCell, viewMonth, viewYear]);

  const content = (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.25 } }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            onClick={onClose}
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-light-scrim/55 dark:bg-dark-surface-container-lowest/75 backdrop-blur-md"
          >
            {/* Fly-out & spring scale wrapper */}
            <motion.div
              initial={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : { x: triggerOffset.x, y: triggerOffset.y, scale: 0.16, opacity: 0 }
              }
              animate={{
                x: 0,
                y: 0,
                scale: 1,
                opacity: 1,
                transition: prefersReducedMotion
                  ? { duration: 0.05 }
                  : { duration: 0.48, ease: [0.16, 1, 0.3, 1] },
              }}
              exit={
                prefersReducedMotion
                  ? { opacity: 0 }
                  : {
                      x: triggerOffset.x,
                      y: triggerOffset.y,
                      scale: 0.16,
                      opacity: 0,
                      transition: { duration: 0.35, ease: [0.55, 0, 0.75, 0.2] },
                    }
              }
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[600px]"
            >
              {/* Impact shake wrapper */}
              <motion.div animate={shakeControls}>
                <section
                  ref={modalRef}
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="streak-calendar-title"
                  onMouseMove={handleModalMouseMove}
                  onMouseLeave={handleModalMouseLeave}
                  className="calendar-glass-modal relative w-full rounded-xl p-4 sm:p-5 max-h-[calc(100dvh-2rem)] overflow-y-auto overflow-x-hidden playlist-scroll"
                >
                  <div className="absolute inset-0 rounded-xl overflow-hidden pointer-events-none">
                    {/* Dynamic Cursor Halo */}
                    <div ref={haloRef} className="calendar-modal-halo" />

                    {/* Subtle Snowflake Watermark */}
                    <span
                      aria-hidden="true"
                      className="material-symbols-outlined absolute -top-4 -right-4 text-[104px] text-light-on-surface/[0.04] dark:text-dark-on-surface/[0.04] pointer-events-none select-none"
                    >
                      ac_unit
                    </span>
                  </div>

                  <div className="relative z-10 flex flex-col gap-3.5">
                    {/* 1. Header */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl bg-light-tertiary/15 dark:bg-dark-tertiary/15 border border-light-tertiary/30 dark:border-dark-tertiary/30 flex items-center justify-center shadow-[0_0_16px_rgba(235,194,85,0.2)] shrink-0">
                          <span
                            className="material-symbols-outlined text-light-tertiary dark:text-dark-tertiary text-[20px]"
                            style={{ fontVariationSettings: "'FILL' 1" }}
                            aria-hidden="true"
                          >
                            local_fire_department
                          </span>
                        </div>
                        <div>
                          <h1
                            id="streak-calendar-title"
                            className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface leading-tight"
                          >
                            Lịch Điểm Danh &amp; Chuỗi Ngày Học
                          </h1>
                          <p className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Giữ nhịp học mỗi ngày cùng không khí mùa đông ấm áp
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        autoFocus
                        aria-label="Đóng lịch điểm danh"
                        title="Đóng"
                        onClick={(e) => {
                          spawnNeonRipple(e);
                          onClose();
                        }}
                        className="ripple-host w-8 h-8 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high/80 border border-light-outline-variant/50 dark:border-dark-outline-variant/50 flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-secondary dark:hover:text-dark-secondary transition-colors active:scale-95 shrink-0"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          close
                        </span>
                      </button>
                    </div>

                    {/* 2. 3 Streak Metric Cards */}
                    <div className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl bg-light-surface-container-low/85 dark:bg-dark-surface-container-low/80 border border-light-primary/30 dark:border-dark-primary/30 p-2.5 sm:p-3 flex flex-col gap-0.5 shadow-[0_0_16px_rgba(136,214,175,0.12)]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            Chuỗi hiện tại
                          </span>
                          <span
                            className="material-symbols-outlined text-light-primary dark:text-dark-primary text-[16px]"
                            style={{ fontVariationSettings: "'FILL' 1" }}
                            aria-hidden="true"
                          >
                            bolt
                          </span>
                        </div>
                        <div className="flex items-baseline gap-1">
                          <span className="font-headline text-headline-md font-mono text-light-primary dark:text-dark-primary tabular-nums">
                            {streak?.current_streak ?? 0}
                          </span>
                          <span className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            ngày
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl bg-light-surface-container-low/85 dark:bg-dark-surface-container-low/80 border border-light-tertiary/30 dark:border-dark-tertiary/30 p-2.5 sm:p-3 flex flex-col gap-0.5 shadow-[0_0_14px_rgba(235,194,85,0.10)]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            Kỷ lục
                          </span>
                          <span
                            className="material-symbols-outlined text-light-tertiary dark:text-dark-tertiary text-[16px]"
                            style={{ fontVariationSettings: "'FILL' 1" }}
                            aria-hidden="true"
                          >
                            emoji_events
                          </span>
                        </div>
                        <div className="flex items-baseline gap-1">
                          <span className="font-headline text-headline-md font-mono text-light-tertiary dark:text-dark-tertiary tabular-nums">
                            {streak?.longest_streak ?? 0}
                          </span>
                          <span className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            ngày
                          </span>
                        </div>
                      </div>

                      <div className="rounded-xl bg-light-surface-container-low/85 dark:bg-dark-surface-container-low/80 border border-light-secondary/30 dark:border-dark-secondary/30 p-2.5 sm:p-3 flex flex-col gap-0.5 shadow-[0_0_14px_rgba(255,179,179,0.09)]">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            Tổng số ngày
                          </span>
                          <span
                            className="material-symbols-outlined text-light-secondary dark:text-dark-secondary text-[16px]"
                            style={{ fontVariationSettings: "'FILL' 1" }}
                            aria-hidden="true"
                          >
                            favorite
                          </span>
                        </div>
                        <div className="flex items-baseline gap-1">
                          <span className="font-headline text-headline-md font-mono text-light-secondary dark:text-dark-secondary tabular-nums">
                            {streak?.total_days ?? 0}
                          </span>
                          <span className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            ngày
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 3. Month Navigation & Monthly Progress */}
                    <div className="rounded-xl bg-light-surface-container-low/75 dark:bg-dark-surface-container-low/70 border border-light-outline-variant/40 dark:border-dark-outline-variant/40 p-3 flex flex-col gap-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label="Tháng trước"
                            onClick={handlePrevMonth}
                            className="ripple-host w-7 h-7 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-high/70 border border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors active:scale-95"
                          >
                            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                              chevron_left
                            </span>
                          </button>

                          <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface min-w-[126px] text-center tabular-nums">
                            Tháng {viewMonth + 1}, {viewYear}
                          </h2>

                          <button
                            type="button"
                            aria-label="Tháng sau"
                            onClick={handleNextMonth}
                            className="ripple-host w-7 h-7 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-high/70 border border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors active:scale-95"
                          >
                            <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                              chevron_right
                            </span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="font-body text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Tiến độ tháng:
                          </span>
                          <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary font-semibold tabular-nums">
                            {studiedInMonth} / {dayCells.length} ngày
                          </span>
                        </div>
                      </div>

                      <div className="w-full h-1.5 bg-light-surface-container-highest/70 dark:bg-dark-surface-container-highest/60 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-light-primary to-light-tertiary dark:from-dark-primary dark:to-dark-tertiary transition-all duration-500 ease-out"
                          style={{ width: `${monthProgressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* 4. Calendar Grid (T2 -> CN) */}
                    <div className="flex flex-col gap-1.5">
                      <div className="grid grid-cols-7 gap-1.5 text-center">
                        {WEEKDAY_HEADERS.map((wd, i) => (
                          <div
                            key={wd}
                            className={`font-label text-[11px] py-0.5 ${
                              i === 6
                                ? "text-light-secondary dark:text-dark-secondary"
                                : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                            }`}
                          >
                            {wd}
                          </div>
                        ))}
                      </div>

                      <div className="overflow-x-hidden px-0.5 py-0.5">
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.div
                            key={`${viewYear}-${viewMonth}`}
                            initial={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, x: monthDir * 16 }
                            }
                            animate={{ opacity: 1, x: 0 }}
                            exit={
                              prefersReducedMotion
                                ? { opacity: 0 }
                                : { opacity: 0, x: monthDir * -16 }
                            }
                            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                            className="grid grid-cols-7 gap-1.5"
                          >
                            {Array.from({ length: leadingEmptyCount }, (_, i) => (
                              <div key={`empty-${i}`} className="h-9 rounded-lg" />
                            ))}

                            {dayCells.map((cell) => {
                              const stateClasses =
                                cell.isToday && !cell.isStudied
                                  ? "today-breathe bg-light-tertiary/15 dark:bg-dark-tertiary/15 border-light-tertiary dark:border-dark-tertiary text-light-tertiary dark:text-dark-tertiary font-semibold"
                                  : cell.isStudied
                                    ? "bg-light-primary/15 dark:bg-dark-primary/15 border-light-primary/50 dark:border-dark-primary/50 text-light-primary dark:text-dark-primary shadow-[0_0_10px_rgba(136,214,175,0.16)]"
                                    : "bg-light-surface-container-low/75 dark:bg-dark-surface-container-low/60 border-light-outline-variant/35 dark:border-dark-outline-variant/30 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary/50 dark:hover:border-dark-primary/50 hover:text-light-on-surface dark:hover:text-dark-on-surface";

                              const celebrateToday =
                                cell.isToday && cell.isStudied && justCheckedIn;

                              return (
                                <button
                                  key={cell.iso}
                                  type="button"
                                  onMouseEnter={() => setHoveredCell(cell)}
                                  onMouseLeave={() => setHoveredCell(null)}
                                  onFocus={() => setHoveredCell(cell)}
                                  onClick={spawnNeonRipple}
                                  aria-label={`Ngày ${cell.day} tháng ${viewMonth + 1}: ${
                                    cell.isStudied
                                      ? "Đã học"
                                      : cell.isToday
                                        ? "Hôm nay chưa điểm danh"
                                        : "Chưa học"
                                  }`}
                                  className={`calendar-day-cell ripple-host h-9 rounded-lg flex flex-col items-center justify-center font-mono text-[13px] border tabular-nums ${stateClasses} ${
                                    celebrateToday ? "celebrate-flash" : ""
                                  }`}
                                >
                                  <span className="leading-none">{cell.day}</span>
                                  {cell.isStudied && (
                                    <span
                                      aria-hidden="true"
                                      className={`material-symbols-outlined text-[11px] text-light-primary dark:text-dark-primary mt-0.5 ${
                                        celebrateToday ? "stamp-animate" : ""
                                      }`}
                                      style={{ fontVariationSettings: "'FILL' 1" }}
                                    >
                                      check_circle
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </motion.div>
                        </AnimatePresence>
                      </div>

                      {/* Live Day Hover Status Pill */}
                      <div className="mt-0.5 px-2.5 py-1 rounded-lg bg-light-surface-container-low/70 dark:bg-dark-surface-container-low/65 border border-light-outline-variant/30 dark:border-dark-outline-variant/30 flex items-center gap-1.5 text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span
                          className="material-symbols-outlined text-[14px] text-light-primary dark:text-dark-primary"
                          aria-hidden="true"
                        >
                          event_available
                        </span>
                        <span className="truncate">{hoverStatusText}</span>
                      </div>
                    </div>

                    {/* 5. Footer */}
                    <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-0.5">
                      <div className="flex items-center gap-1.5 text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        <span
                          className="material-symbols-outlined text-light-tertiary dark:text-dark-tertiary text-[16px]"
                          aria-hidden="true"
                        >
                          auto_awesome
                        </span>
                        <p className="font-body text-[11px]">
                          Mỗi lần nộp bài dịch hệ thống sẽ tự động đánh dấu ngày học!
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={checkingIn || Boolean(streak?.studied_today)}
                        onClick={handleCheckin}
                        className={`ripple-host px-4 py-2 rounded-full font-label text-label-sm active:scale-95 transition-all duration-200 flex items-center gap-1.5 whitespace-nowrap ${
                          streak?.studied_today
                            ? `bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary border border-light-primary/50 dark:border-dark-primary/50 ${
                                justCheckedIn ? "celebrate-flash stamp-animate" : ""
                              }`
                            : "neon-gradient-btn shadow-[0_0_20px_rgba(136,214,175,0.3)] hover:shadow-[0_0_28px_rgba(136,214,175,0.5)]"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          {streak?.studied_today ? "task_alt" : "verified"}
                        </span>
                        <span>
                          {streak?.studied_today
                            ? "Hôm nay đã điểm danh"
                            : checkingIn
                              ? "Đang lưu..."
                              : "Điểm danh hôm nay"}
                        </span>
                      </button>
                    </div>
                  </div>
                </section>
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );

  if (typeof document === "undefined") return null;
  return createPortal(content, document.body);
}
