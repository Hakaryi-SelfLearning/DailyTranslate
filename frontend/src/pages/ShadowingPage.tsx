import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Lesson } from "../types";
import {
  compareSpokenSentence,
  extractPracticeSentences,
  type SpokenComparison,
} from "../utils/practiceData";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/tts";

interface ShadowingPageProps {
  lessons: Lesson[];
  onRefreshStreak: () => Promise<void>;
}

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, any>;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

type CommutePhase = "idle" | "vi_cue" | "speak_pause" | "en_model";

export function ShadowingPage({ lessons, onRefreshStreak }: ShadowingPageProps) {
  const ttsSupported = useMemo(() => isTtsSupported(), []);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const sentences = useMemo(() => extractPracticeSentences(lessons), [lessons]);

  const [mode, setMode] = useState<"practice" | "commute">("practice");
  const [idx, setIdx] = useState(0);
  const [ttsLang, setTtsLang] = useState<"en-US" | "en-GB">("en-US");
  const [ttsRate, setTtsRate] = useState(1.0);

  // Full-practice state
  const [peeked, setPeeked] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [spokenText, setSpokenText] = useState("");
  const [comparison, setComparison] = useState<SpokenComparison | null>(null);
  const [repsById, setRepsById] = useState<Record<string, number>>({});

  // Commute hands-free state
  const [commuteRunning, setCommuteRunning] = useState(false);
  const [commutePhase, setCommutePhase] = useState<CommutePhase>("idle");
  const [speakSeconds, setSpeakSeconds] = useState<3 | 5 | 7>(5);
  const [enRepeats, setEnRepeats] = useState<1 | 2>(2);
  const [speakViCue, setSpeakViCue] = useState(true);
  const [countdown, setCountdown] = useState(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const runIdRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);
  const checkedInRef = useRef(false);

  const safeIdx = Math.min(idx, Math.max(0, sentences.length - 1));
  const current = sentences[safeIdx] ?? null;

  const stopAll = useCallback(() => {
    runIdRef.current += 1;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (intervalRef.current) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    stopSpeaking();
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setIsListening(false);
    setCommuteRunning(false);
    setCommutePhase("idle");
    setCountdown(0);
  }, []);

  useEffect(() => {
    return () => {
      stopAll();
    };
  }, [stopAll]);

  useEffect(() => {
    setPeeked(false);
    setSpokenText("");
    setComparison(null);
  }, [safeIdx]);

  const maybeCheckinStreak = useCallback(() => {
    if (checkedInRef.current) return;
    checkedInRef.current = true;
    api
      .checkinStreak()
      .then(() => onRefreshStreak())
      .catch(() => {});
  }, [onRefreshStreak]);

  const handleToggleMic = () => {
    if (!current || !speechSupported) return;
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }
    stopSpeaking();
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = ttsLang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev: any) => {
      const transcript = (ev?.results?.[0]?.[0]?.transcript || "").trim();
      setSpokenText(transcript);
      if (transcript) {
        const cmp = compareSpokenSentence(current.en, transcript);
        setComparison(cmp);
        setPeeked(true);
        if (cmp.accuracyPct >= 75) {
          setRepsById((prev) => ({
            ...prev,
            [current.id]: (prev[current.id] || 0) + 1,
          }));
          maybeCheckinStreak();
        }
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const runCommuteStep = useCallback(
    (stepIdx: number) => {
      if (sentences.length === 0) return;
      const runId = runIdRef.current;
      const item = sentences[stepIdx % sentences.length];
      setIdx(stepIdx % sentences.length);
      setCommutePhase("vi_cue");
      setCountdown(0);

      const startEnPhase = () => {
        if (runIdRef.current !== runId) return;
        setCommutePhase("en_model");
        const playRep = (rep: number) => {
          if (runIdRef.current !== runId) return;
          speakText(item.en, {
            lang: ttsLang,
            rate: ttsRate,
            onEnd: () => {
              if (runIdRef.current !== runId) return;
              if (rep < enRepeats) {
                timerRef.current = window.setTimeout(() => playRep(rep + 1), 900);
              } else {
                timerRef.current = window.setTimeout(
                  () => runCommuteStep((stepIdx + 1) % sentences.length),
                  1400
                );
              }
            },
          });
        };
        playRep(1);
      };

      const startSpeakPause = () => {
        if (runIdRef.current !== runId) return;
        setCommutePhase("speak_pause");
        setCountdown(speakSeconds);
        let left = speakSeconds;
        intervalRef.current = window.setInterval(() => {
          if (runIdRef.current !== runId) return;
          left -= 1;
          setCountdown(Math.max(0, left));
          if (left <= 0 && intervalRef.current) {
            window.clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
        }, 1000);
        timerRef.current = window.setTimeout(() => {
          if (intervalRef.current) {
            window.clearInterval(intervalRef.current);
            intervalRef.current = null;
          }
          startEnPhase();
        }, speakSeconds * 1000);
      };

      if (speakViCue && ttsSupported) {
        speakText(item.vi, {
          lang: "vi-VN",
          rate: 1.0,
          onEnd: () => {
            timerRef.current = window.setTimeout(startSpeakPause, 400);
          },
        });
      } else {
        timerRef.current = window.setTimeout(startSpeakPause, 1200);
      }
    },
    [sentences, speakViCue, ttsSupported, speakSeconds, ttsLang, ttsRate, enRepeats]
  );

  const toggleCommute = () => {
    if (commuteRunning) {
      stopAll();
      return;
    }
    runIdRef.current += 1;
    setCommuteRunning(true);
    maybeCheckinStreak();
    runCommuteStep(safeIdx);
  };

  const currentReps = current ? repsById[current.id] || 0 : 0;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="neon-hero-panel rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex items-start sm:items-center gap-gutter-md">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-light-tertiary/15 dark:bg-dark-tertiary/20 border border-light-tertiary/35 dark:border-dark-tertiary/40 flex items-center justify-center text-light-tertiary dark:text-dark-tertiary shrink-0">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              spatial_audio_off
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Luyện Phản Xạ Nói Lặp &amp; Rảnh Tay
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Chuyển hóa câu dịch viết thành phản xạ nói tự động (kiểu Glossika): tập trung có kiểm tra khớp từ hoặc rảnh tay khi di chuyển.
            </p>
          </div>
        </div>

        {/* Mode Switch */}
        <div className="inline-flex p-1 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant self-start lg:self-center">
          <button
            type="button"
            onClick={() => {
              stopAll();
              setMode("practice");
            }}
            className={`px-3.5 py-1.5 rounded-md font-label text-label-sm transition-colors ${
              mode === "practice"
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
            }`}
          >
            Tập trung (Full-practice)
          </button>
          <button
            type="button"
            onClick={() => {
              stopAll();
              setMode("commute");
            }}
            className={`px-3.5 py-1.5 rounded-md font-label text-label-sm transition-colors ${
              mode === "commute"
                ? "bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary"
                : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
            }`}
          >
            Rảnh tay (Listening-only)
          </button>
        </div>
      </section>

      {/* Voice Settings Bar */}
      <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-wrap items-center gap-x-6 gap-y-2 font-label text-label-sm">
        <div className="flex items-center gap-1.5">
          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Giọng tiếng Anh:</span>
          {(["en-US", "en-GB"] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setTtsLang(lang)}
              className={`px-2.5 py-0.5 rounded-sm border ${
                ttsLang === lang
                  ? "bg-light-primary/15 dark:bg-dark-primary/20 border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                  : "border-light-outline-variant dark:border-dark-outline-variant"
              }`}
            >
              {lang === "en-US" ? "Anh-Mỹ" : "Anh-Anh"}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="shd-rate" className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Tốc độ:
          </label>
          <input
            id="shd-rate"
            type="range"
            min={0.8}
            max={1.2}
            step={0.1}
            value={ttsRate}
            onChange={(e) => setTtsRate(parseFloat(e.target.value))}
            className="w-20 accent-light-primary dark:accent-dark-primary"
          />
          <span className="font-mono text-light-primary dark:text-dark-primary tabular-nums">
            {ttsRate.toFixed(1)}x
          </span>
        </div>

        {mode === "commute" && (
          <>
            <div className="flex items-center gap-1.5">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Nghỉ nói:</span>
              {([3, 5, 7] as const).map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setSpeakSeconds(sec)}
                  className={`px-2 py-0.5 rounded-sm border tabular-nums ${
                    speakSeconds === sec
                      ? "bg-light-secondary/15 border-light-secondary text-light-secondary dark:text-dark-secondary"
                      : "border-light-outline-variant dark:border-dark-outline-variant"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Lặp câu EN:</span>
              {([1, 2] as const).map((rep) => (
                <button
                  key={rep}
                  type="button"
                  onClick={() => setEnRepeats(rep)}
                  className={`px-2 py-0.5 rounded-sm border tabular-nums ${
                    enRepeats === rep
                      ? "bg-light-primary/15 border-light-primary text-light-primary dark:text-dark-primary"
                      : "border-light-outline-variant dark:border-dark-outline-variant"
                  }`}
                >
                  {rep}×
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={speakViCue}
                onChange={(e) => setSpeakViCue(e.target.checked)}
                className="accent-light-primary"
              />
              <span>Đọc câu gợi ý tiếng Việt</span>
            </label>
          </>
        )}
      </section>

      {current && mode === "practice" && (
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2 font-label text-label-sm">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-semibold tabular-nums">
                Câu {safeIdx + 1} / {sentences.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 tabular-nums">
                Rep: {currentReps} / 3
              </span>
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {current.lessonTitle}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setIdx((i) => Math.max(0, i - 1))}
                className="px-3 py-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-45"
              >
                ← Trước
              </button>
              <button
                type="button"
                disabled={safeIdx >= sentences.length - 1}
                onClick={() => setIdx((i) => Math.min(sentences.length - 1, i + 1))}
                className="px-3 py-1 rounded-md border border-light-outline-variant dark:border-dark-outline-variant disabled:opacity-45"
              >
                Tiếp →
              </button>
            </div>
          </div>

          {/* Vietnamese Cue */}
          <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-primary/30 p-gutter-md">
            <p className="font-label text-label-sm text-light-primary dark:text-dark-primary font-semibold mb-1">
              Mồi phản xạ (Tiếng Việt):
            </p>
            <p className="font-body text-body-lg text-light-on-surface dark:text-dark-on-surface">
              {current.vi}
            </p>
          </div>

          {/* Blurred Target Sentence + Take a Peek */}
          <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Câu tiếng Anh mẫu:
              </span>
              <button
                type="button"
                onClick={() => setPeeked((p) => !p)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  {peeked ? "visibility_off" : "visibility"}
                </span>
                {peeked ? "Làm mờ lại" : "Hé nhìn (Take a Peek)"}
              </button>
            </div>
            <p
              className={`font-headline text-headline-sm leading-relaxed transition-all duration-200 ${
                peeked ? "blur-0 select-text" : "blur-md select-none opacity-65"
              }`}
            >
              {current.en}
            </p>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!ttsSupported}
              onClick={() => speakText(current.en, { lang: ttsLang, rate: ttsRate })}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                volume_up
              </span>
              Nghe mẫu
            </button>
            <button
              type="button"
              disabled={!ttsSupported}
              onClick={() => speakText(current.en, { lang: ttsLang, rate: 0.8 })}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-tertiary dark:text-dark-tertiary disabled:opacity-50"
            >
              Nghe chậm 0.8x
            </button>
            {speechSupported ? (
              <button
                type="button"
                onClick={handleToggleMic}
                className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-full font-label text-label-lg shadow-sm transition-all ${
                  isListening
                    ? "bg-red-500 text-white animate-pulse"
                    : "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {isListening ? "mic" : "mic_none"}
                </span>
                {isListening ? "Đang nghe — bấm để dừng" : "Đọc nhại theo"}
              </button>
            ) : (
              <span className="font-label text-label-sm text-amber-600 dark:text-amber-300">
                Trình duyệt chưa hỗ trợ mic nhận diện giọng nói.
              </span>
            )}
          </div>

          {/* Spoken Word Matching Result */}
          {comparison && (
            <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-label text-label-sm">
                <span
                  className={
                    comparison.accuracyPct >= 75
                      ? "text-emerald-700 dark:text-emerald-300 font-semibold"
                      : "text-amber-700 dark:text-amber-300 font-semibold"
                  }
                >
                  Độ khớp phát âm: {comparison.matchedCount}/{comparison.totalCount} từ ({comparison.accuracyPct}%)
                  {comparison.accuracyPct >= 75 ? " · +1 Rep!" : " · Thử đọc lại rõ hơn nhé"}
                </span>
              </div>
              <p className="font-body text-body-lg leading-relaxed flex flex-wrap gap-x-1.5 gap-y-1">
                {comparison.words.map((w, i) => (
                  <span
                    key={i}
                    className={
                      w.matched
                        ? "text-emerald-700 dark:text-emerald-300 bg-emerald-500/12 px-1 rounded"
                        : "text-red-700 dark:text-red-300 bg-red-500/12 px-1 rounded underline decoration-dotted"
                    }
                  >
                    {w.word}
                  </span>
                ))}
              </p>
              {spokenText && (
                <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Hệ thống nghe được: “{spokenText}”
                </p>
              )}
            </div>
          )}
        </section>
      )}

      {current && mode === "commute" && (
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl flex flex-col items-center text-center gap-gutter-lg">
          <div className="flex items-center gap-2 font-label text-label-sm">
            <span className="px-3 py-1 rounded-full bg-light-secondary/15 text-light-secondary dark:text-dark-secondary font-semibold tabular-nums">
              Câu {safeIdx + 1} / {sentences.length}
            </span>
            <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high">
              {commutePhase === "vi_cue"
                ? "Pha 1 · Nghe gợi ý tiếng Việt"
                : commutePhase === "speak_pause"
                  ? `Pha 2 · Đến lượt bạn nói (${countdown}s)`
                  : commutePhase === "en_model"
                    ? "Pha 3 · Nghe đối chiếu bản xứ"
                    : "Sẵn sàng bắt đầu"}
            </span>
          </div>

          <div className="max-w-2xl flex flex-col gap-4">
            <p className="font-headline text-headline-sm sm:text-headline-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
              {current.vi}
            </p>
            <p
              className={`font-body text-body-lg text-light-primary dark:text-dark-primary transition-all duration-300 ${
                commutePhase === "en_model" || commutePhase === "idle"
                  ? "opacity-100 blur-0"
                  : "opacity-25 blur-sm select-none"
              }`}
            >
              {current.en}
            </p>
          </div>

          {commutePhase === "speak_pause" && (
            <div className="w-20 h-20 rounded-full border-4 border-light-secondary dark:border-dark-secondary flex items-center justify-center font-display text-headline-lg text-light-secondary dark:text-dark-secondary tabular-nums animate-pulse">
              {countdown}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={!ttsSupported}
              onClick={toggleCommute}
              className={`inline-flex items-center gap-2 px-7 py-3.5 rounded-full font-label text-label-lg shadow-lg transition-transform active:scale-95 disabled:opacity-50 ${
                commuteRunning
                  ? "bg-red-500 text-white"
                  : "bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary"
              }`}
            >
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                {commuteRunning ? "pause_circle" : "play_circle"}
              </span>
              {commuteRunning ? "Tạm dừng phiên rảnh tay" : "Bắt đầu phiên rảnh tay"}
            </button>
          </div>

          <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-lg">
            Vòng lặp tự động: <strong>Gợi ý tiếng Việt</strong> → <strong>Khoảng lặng {speakSeconds}s để bạn tự nói thành tiếng</strong> → <strong>Phát giọng bản xứ {enRepeats} lần</strong> → tự chuyển câu tiếp theo.
          </p>
        </section>
      )}
    </div>
  );
}
