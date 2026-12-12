import { useEffect, useState } from "react";
import { spawnNeonRipple } from "../utils/interactiveEffects";

const PRESET_MINUTES = [10, 15, 20];

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.6);
  } catch {
    // Audio playback optional
  }
}

export function FocusTimer() {
  const [minutes, setMinutes] = useState(15);
  const [secondsLeft, setSecondsLeft] = useState(15 * 60);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          playGentleChime();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const handleSelectPreset = (mins: number) => {
    setRunning(false);
    setFinished(false);
    setMinutes(mins);
    setSecondsLeft(mins * 60);
  };

  const handleReset = () => {
    setRunning(false);
    setFinished(false);
    setSecondsLeft(minutes * 60);
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  const totalSec = minutes * 60;
  const pct = totalSec > 0 ? Math.round(((totalSec - secondsLeft) / totalSec) * 100) : 0;

  return (
    <div
      className="relative z-10 flex flex-col gap-1.5 bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant rounded-lg px-gutter-md py-2.5 shadow-sm"
      aria-label="Đồng hồ tập trung dịch"
    >
      <div className="flex flex-wrap items-center gap-gutter-sm">
        <div className="flex items-center gap-1.5 pr-gutter-sm border-r border-light-outline-variant dark:border-dark-outline-variant">
          <span
            className={`material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary ${
              running ? "pulse-dot" : ""
            }`}
            aria-hidden="true"
          >
            timer
          </span>
          <span
            className={`font-mono text-title-lg tabular-nums ${
              finished
                ? "text-light-primary dark:text-dark-primary"
                : "text-light-on-surface dark:text-dark-on-surface"
            }`}
          >
            {mm}:{ss}
          </span>
          {finished && (
            <span className="px-2 py-0.5 rounded-full bg-light-primary/15 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm">
              Xong phiên!
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {PRESET_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={(e) => {
                spawnNeonRipple(e);
                handleSelectPreset(m);
              }}
              className={`ripple-host px-2.5 py-1 rounded-sm font-label text-label-sm tabular-nums transition-colors ${
                minutes === m
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
              }`}
            >
              {m}p
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 pl-gutter-xs">
          <button
            type="button"
            onClick={(e) => {
              spawnNeonRipple(e);
              if (secondsLeft === 0) setSecondsLeft(minutes * 60);
              setFinished(false);
              setRunning((r) => !r);
            }}
            className="ripple-host inline-flex items-center gap-1 px-3 py-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary font-label text-label-sm hover:opacity-90 active:scale-95 transition-transform"
          >
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              {running ? "pause" : "play_arrow"}
            </span>
            <span>{running ? "Tạm dừng" : secondsLeft < totalSec && secondsLeft > 0 ? "Tiếp tục" : "Bắt đầu"}</span>
          </button>

          <button
            type="button"
            onClick={handleReset}
            aria-label="Đặt lại đồng hồ"
            title="Đặt lại đồng hồ"
            className="w-8 h-8 rounded-md flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high active:scale-95 transition-transform"
          >
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              restart_alt
            </span>
          </button>
        </div>
      </div>

      <div className="w-full h-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden">
        <div
          className="neon-progress-fill h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
