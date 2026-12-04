import { useEffect, useState } from "react";
import { Pause, Play, RotateCcw, Timer } from "lucide-react";

const PRESET_MINUTES = [10, 15, 20];

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18); // A5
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
    <div className="focus-timer" aria-label="Đồng hồ tập trung dịch">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <Timer size={16} color="var(--color-primary)" aria-hidden="true" />
          <strong style={{ fontSize: "1.05rem", fontVariantNumeric: "tabular-nums", color: finished ? "var(--color-success)" : "var(--color-text)" }}>
            {mm}:{ss}
          </strong>
          {finished && <span className="badge badge-success">Xong phiên!</span>}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {PRESET_MINUTES.map((m) => (
            <button
              key={m}
              type="button"
              className={`btn ${minutes === m ? "btn-amber" : "btn-outline"}`}
              style={{ padding: "3px 8px", fontSize: "0.75rem" }}
              onClick={() => handleSelectPreset(m)}
            >
              {m}p
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: "5px 10px", fontSize: "0.78rem" }}
            onClick={() => {
              if (secondsLeft === 0) setSecondsLeft(minutes * 60);
              setFinished(false);
              setRunning((r) => !r);
            }}
          >
            {running ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
            <span>{running ? "Tạm dừng" : "Bắt đầu"}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: "5px 8px" }}
            aria-label="Đặt lại đồng hồ"
            onClick={handleReset}
          >
            <RotateCcw size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="focus-timer-track" aria-hidden="true">
        <div className="focus-timer-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
