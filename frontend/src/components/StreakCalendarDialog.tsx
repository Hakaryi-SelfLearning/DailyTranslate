import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Flame, Trophy, X } from "lucide-react";
import type { StreakInfo } from "../types";
import { CalendarCornerCat, PawBadgeIcon, PeekingCat } from "./CartoonCats";

interface StreakCalendarDialogProps {
  open: boolean;
  onClose: () => void;
  streak: StreakInfo | null;
  onCheckinToday: () => Promise<void>;
}

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

export function StreakCalendarDialog({
  open,
  onClose,
  streak,
  onCheckinToday,
}: StreakCalendarDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  const initialDate = streak?.today ? new Date(streak.today + "T00:00:00") : new Date();
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth()); // 0-indexed

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const studiedSet = new Set(streak?.studied_dates ?? []);
  const todayStr = streak?.today ?? new Date().toISOString().slice(0, 10);

  // Compute days grid (Monday-first)
  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  // JS getDay(): 0=Sun..6=Sat -> convert to 0=Mon..6=Sun
  const startOffset = (firstOfMonth.getDay() + 6) % 7;

  const cells: Array<{ day: number | null; dateStr?: string }> = [];
  for (let i = 0; i < startOffset; i++) {
    cells.push({ day: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const mm = String(viewMonth + 1).padStart(2, "0");
    const dd = String(d).padStart(2, "0");
    cells.push({ day: d, dateStr: `${viewYear}-${mm}-${dd}` });
  }

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleCheckin = async () => {
    setCheckingIn(true);
    try {
      await onCheckinToday();
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="streak-dialog"
      aria-labelledby="streak-calendar-title"
      onClose={onClose}
    >
      <PeekingCat style={{ marginBottom: -8 }} />

      {/* Wall Calendar Card */}
      <div className="wall-calendar">
        {/* Calendar Binding Header */}
        <div className="wall-calendar-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <CalendarDays size={20} aria-hidden="true" />
            <h1 id="streak-calendar-title" style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>
              Tờ Lịch Streak Học Tập
            </h1>
          </div>
          <button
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

        {/* Month Navigation */}
        <div className="calendar-month-nav">
          <button type="button" className="btn btn-outline" style={{ padding: "5px 9px" }} onClick={goPrevMonth} aria-label="Tháng trước">
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <strong style={{ fontSize: "1rem", color: "var(--color-text)" }}>
            Tháng {viewMonth + 1} / {viewYear}
          </strong>
          <button type="button" className="btn btn-outline" style={{ padding: "5px 9px" }} onClick={goNextMonth} aria-label="Tháng sau">
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>

        {/* Weekday Headers */}
        <div className="calendar-grid">
          {WEEKDAYS.map((wd) => (
            <div key={wd} className="calendar-weekday">
              {wd}
            </div>
          ))}

          {cells.map((cell, idx) => {
            if (!cell.day || !cell.dateStr) {
              return <div key={`empty-${idx}`} className="calendar-cell empty" />;
            }
            const isStudied = studiedSet.has(cell.dateStr);
            const isToday = cell.dateStr === todayStr;
            return (
              <div
                key={cell.dateStr}
                className={`calendar-cell ${isStudied ? "studied" : ""} ${isToday ? "today" : ""}`}
                title={isStudied ? `${cell.dateStr}: Đã học!` : cell.dateStr}
              >
                <span className="calendar-day-num">{cell.day}</span>
                {isStudied && (
                  <span className="calendar-paw" aria-label="Đã học">
                    <PawBadgeIcon size={15} />
                  </span>
                )}
              </div>
            );
          })}
        </div>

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
      </div>
    </dialog>
  );
}
