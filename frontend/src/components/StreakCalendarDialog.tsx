import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Flame, Trophy, X } from "lucide-react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useAnimationControls,
  useReducedMotion,
  type Transition,
} from "motion/react";
import type { Theme } from "../hooks/useTheme";
import type { StreakInfo } from "../types";
import { playStampSound } from "../audio/stampSound";
import { CalendarCornerCat, PawBadgeIcon, PeekingCat } from "./CartoonCats";
import { CalendarCard } from "./pin-ui";

interface StreakCalendarDialogProps {
  open: boolean;
  onClose: () => void;
  streak: StreakInfo | null;
  onCheckinToday: () => Promise<void>;
  theme?: Theme;
}

const STAMP_SEEN_PREFIX = "dt_stamp_seen_";
const OPEN_ANIM_MS = 950;

// Stamp timeline (seconds)
const STAMP_DURATION = 1.35;
const STAMP_IMPACT_AT = 0.42; // fraction of duration when stamp hits paper

// Stable references so re-renders (ink landing) don't restart the stamp animation
const STAMP_INITIAL = { y: -120, opacity: 0, rotate: -12, scaleY: 1 };
const STAMP_ANIMATE = {
  y: [-120, -70, 0, 0, -130],
  opacity: [0, 1, 1, 1, 0],
  rotate: [-12, -8, -6, -6, 4],
  scaleY: [1, 1, 0.86, 1, 1],
};
const STAMP_TRANSITION: Transition = {
  duration: STAMP_DURATION,
  times: [0, 0.22, STAMP_IMPACT_AT, 0.62, 1],
  ease: ["easeOut", [0.7, 0, 1, 0.6], "easeOut", [0.4, 0, 0.6, 1]],
};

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

/** Offset from viewport center to the navbar streak button, used for zoom-from-trigger. */
function getTriggerOffset(): { x: number; y: number } {
  if (typeof document === "undefined") return { x: 0, y: -240 };
  const el = document.querySelector<HTMLElement>("[data-streak-trigger]");
  if (!el) return { x: 0, y: -240 };
  const r = el.getBoundingClientRect();
  return {
    x: r.left + r.width / 2 - window.innerWidth / 2,
    y: r.top + r.height / 2 - window.innerHeight / 2,
  };
}

const INK_DROPS = [
  { x: -26, y: -14, s: 6 },
  { x: 24, y: -18, s: 5 },
  { x: -20, y: 18, s: 4 },
  { x: 28, y: 14, s: 6 },
  { x: 2, y: -28, s: 4 },
  { x: -32, y: 2, s: 3 },
];

export function StreakCalendarDialog({
  open,
  onClose,
  streak,
  onCheckinToday,
  theme,
}: StreakCalendarDialogProps) {
  const prefersReducedMotion = useReducedMotion();
  const [checkingIn, setCheckingIn] = useState(false);
  const shakeControls = useAnimationControls();
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  const todayStr = streak?.today ?? new Date().toISOString().slice(0, 10);
  const todayDate = new Date(todayStr + "T00:00:00");

  const [viewYear, setViewYear] = useState(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(todayDate.getMonth()); // 0-indexed

  const [openAnimDone, setOpenAnimDone] = useState(false);
  const [stampPlaying, setStampPlaying] = useState(false);
  const [inkLanded, setInkLanded] = useState(false);
  const impactTimerRef = useRef<number | null>(null);

  // Compute the trigger offset each time the calendar opens
  const triggerOffset = useMemo(() => (open ? getTriggerOffset() : { x: 0, y: -240 }), [open]);

  // Reset view to current month on open; track open-animation completion
  useEffect(() => {
    if (!open) {
      setOpenAnimDone(false);
      setStampPlaying(false);
      setInkLanded(false);
      return;
    }
    setViewYear(todayDate.getFullYear());
    setViewMonth(todayDate.getMonth());
    const t = window.setTimeout(() => setOpenAnimDone(true), prefersReducedMotion ? 50 : OPEN_ANIM_MS);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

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

  // Fire the stamp once per new streak day, after the open animation settles
  useEffect(() => {
    if (!open || !openAnimDone || stampPlaying) return;
    if (!streak?.studied_today || hasSeenStamp(todayStr)) return;
    if (!viewingTodayMonth) return;

    setStampPlaying(true);
    setInkLanded(false);
    const impactMs = (prefersReducedMotion ? 0.05 : STAMP_DURATION * STAMP_IMPACT_AT) * 1000;
    impactTimerRef.current = window.setTimeout(() => {
      setInkLanded(true);
      playStampSound(0.45);
      if (!prefersReducedMotion) {
        void shakeControls.start({
          x: [0, -3, 3, -2, 1, 0],
          y: [0, 2, -1, 1, 0, 0],
          transition: { duration: 0.32, ease: "easeOut" },
        });
      }
    }, impactMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, openAnimDone, streak?.studied_today, todayStr, viewingTodayMonth]);

  useEffect(() => {
    return () => {
      if (impactTimerRef.current) window.clearTimeout(impactTimerRef.current);
    };
  }, []);

  const finishStamp = useCallback(() => {
    if (impactTimerRef.current) {
      window.clearTimeout(impactTimerRef.current);
      impactTimerRef.current = null;
    }
    markStampSeen(todayStr);
    setStampPlaying(false);
    setInkLanded(false);
  }, [todayStr]);

  // Safety net: always end the stamp even if the animation callback never fires
  useEffect(() => {
    if (!stampPlaying) return;
    const ms = prefersReducedMotion ? 600 : STAMP_DURATION * 1000 + 350;
    const t = window.setTimeout(finishStamp, ms);
    return () => window.clearTimeout(t);
  }, [stampPlaying, prefersReducedMotion, finishStamp]);

  const displayedStudiedDates = useMemo(() => {
    const base = streak?.studied_dates ?? [];
    if (stampPlaying && !inkLanded) {
      return base.filter((d) => d !== todayStr);
    }
    return base;
  }, [streak?.studied_dates, stampPlaying, inkLanded, todayStr]);

  const handleCheckin = async () => {
    setCheckingIn(true);
    try {
      if (!viewingTodayMonth) {
        setViewYear(todayDate.getFullYear());
        setViewMonth(todayDate.getMonth());
      }
      await onCheckinToday();
    } finally {
      setCheckingIn(false);
    }
  };

  const content = (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {open && (
          <motion.div
            className="streak-modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.3 } }}
            exit={{ opacity: 0, transition: { duration: 0.35, delay: 0.1 } }}
            onClick={onClose}
          >
            {/* Layer 1: fly out of the navbar streak button to screen center */}
            <motion.div
              className="streak-fly-layer"
              initial={{ x: triggerOffset.x, y: triggerOffset.y, scale: 0.12, opacity: 0 }}
              animate={{
                x: 0,
                y: 0,
                scale: 1,
                opacity: 1,
                transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] },
              }}
              exit={{
                x: triggerOffset.x,
                y: triggerOffset.y,
                scale: 0.12,
                opacity: 0,
                transition: { duration: 0.42, delay: 0.12, ease: [0.55, 0, 0.75, 0.2] },
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Layer 2: hang on the nail and swing gently */}
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby="streak-calendar-title"
                className="streak-swing-layer"
                style={{ transformOrigin: "50% 0%" }}
                initial={{ rotate: -9 }}
                animate={{
                  rotate: [-9, 6, -3.5, 1.8, -0.6, 0],
                  transition: { duration: 1.25, ease: "easeOut", times: [0, 0.22, 0.45, 0.66, 0.84, 1] },
                }}
                exit={{
                  rotate: [0, -4, 8],
                  transition: { duration: 0.3, ease: "easeIn" },
                }}
              >
                <PeekingCat style={{ marginBottom: -8 }} />

                {/* Layer 3: impact shake when the stamp lands */}
                <motion.div className="wall-calendar" animate={shakeControls}>
                  <div className="wall-calendar-header">
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <CalendarDays size={20} aria-hidden="true" />
                      <h1 id="streak-calendar-title" style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>
                        Tờ Lịch Streak Học Tập
                      </h1>
                    </div>
                    <button
                      ref={closeBtnRef}
                      type="button"
                      className="calendar-close-btn"
                      aria-label="Đóng tờ lịch"
                      autoFocus
                      onClick={onClose}
                    >
                      <X size={18} aria-hidden="true" />
                    </button>
                  </div>

                  {/* Stats Strip */}
                  <div className="streak-stats-row">
                    <div className="streak-stat-box">
                      <span className="streak-stat-label">
                        <Flame size={14} color="var(--color-primary)" aria-hidden="true" /> Chuỗi hiện tại
                      </span>
                      <strong className="streak-stat-val">{streak?.current_streak ?? 0} ngày</strong>
                    </div>
                    <div className="streak-stat-box">
                      <span className="streak-stat-label">
                        <Trophy size={14} color="var(--color-amber)" aria-hidden="true" /> Kỷ lục
                      </span>
                      <strong className="streak-stat-val">{streak?.longest_streak ?? 0} ngày</strong>
                    </div>
                    <div className="streak-stat-box">
                      <span className="streak-stat-label">Tổng số ngày</span>
                      <strong className="streak-stat-val">{streak?.total_days ?? 0} ngày</strong>
                    </div>
                  </div>

                  <CalendarCard
                    viewYear={viewYear}
                    viewMonth={viewMonth}
                    onMonthChange={(y, m) => {
                      if (stampPlaying) finishStamp();
                      setViewYear(y);
                      setViewMonth(m);
                    }}
                    studiedDates={displayedStudiedDates}
                    todayStr={todayStr}
                    interactive={false}
                    showProgress={true}
                    showMonthNav={true}
                    theme={theme}
                    renderDayBadge={(info) => {
                      const stampingThisCell = info.isToday && stampPlaying;
                      const showPaw = info.isStudied && (!stampingThisCell || inkLanded);
                      if (!showPaw && !stampingThisCell) return null;

                      return (
                        <>
                          {showPaw &&
                            (stampingThisCell ? (
                              <motion.span
                                className="calendar-paw calendar-paw--inked"
                                aria-label="Đã học"
                                initial={{ scale: 1.6, opacity: 0, rotate: -14 }}
                                animate={{ scale: 1, opacity: 1, rotate: -8 }}
                                transition={{ type: "spring", stiffness: 520, damping: 18 }}
                              >
                                <PawBadgeIcon size={13} />
                              </motion.span>
                            ) : (
                              <span className="calendar-paw" aria-label="Đã học">
                                <PawBadgeIcon size={12} />
                              </span>
                            ))}

                          {stampingThisCell && inkLanded && !prefersReducedMotion && (
                            <span className="ink-splash" aria-hidden="true">
                              {INK_DROPS.map((d, i) => (
                                <motion.span
                                  key={i}
                                  className="ink-drop"
                                  style={{ width: d.s, height: d.s }}
                                  initial={{ x: 0, y: 0, opacity: 0.95, scale: 0.4 }}
                                  animate={{ x: d.x, y: d.y, opacity: 0, scale: 1 }}
                                  transition={{ duration: 0.6, ease: "easeOut" }}
                                />
                              ))}
                            </span>
                          )}

                          {stampingThisCell && !prefersReducedMotion && (
                            <motion.span
                              className="wood-stamp"
                              aria-hidden="true"
                              initial={STAMP_INITIAL}
                              animate={STAMP_ANIMATE}
                              transition={STAMP_TRANSITION}
                              onAnimationComplete={finishStamp}
                            >
                              <span className="wood-stamp-knob" />
                              <span className="wood-stamp-neck" />
                              <span className="wood-stamp-base">
                                <PawBadgeIcon size={16} />
                              </span>
                            </motion.span>
                          )}
                        </>
                      );
                    }}
                  />

                  {/* Footer Action */}
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
                    <span style={{ fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
                      Mỗi lần nộp bản dịch Lượt 1/2 sẽ tự động đóng dấu chân mèo!
                    </span>
                    <button
                      type="button"
                      className={`btn ${streak?.studied_today ? "btn-amber" : "btn-primary"}`}
                      style={{ padding: "8px 14px", fontSize: "0.86rem" }}
                      disabled={checkingIn || streak?.studied_today}
                      onClick={handleCheckin}
                    >
                      <PawBadgeIcon size={15} />
                      <span>{streak?.studied_today ? "Hôm nay đã điểm danh" : checkingIn ? "Đang lưu..." : "Điểm danh hôm nay"}</span>
                    </button>
                  </div>

                  <CalendarCornerCat />
                </motion.div>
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
