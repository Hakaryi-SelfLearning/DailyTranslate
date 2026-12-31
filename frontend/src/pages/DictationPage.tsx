import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Lesson } from "../types";
import {
  evaluateDictationAttempt,
  extractPracticeSentences,
  type DictationEvaluation,
} from "../utils/practiceData";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/tts";

interface DictationPageProps {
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

export function DictationPage({ lessons, onRefreshStreak }: DictationPageProps) {
  const ttsSupported = useMemo(() => isTtsSupported(), []);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const allSentences = useMemo(() => extractPracticeSentences(lessons), [lessons]);

  const sourceOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string; count: number }>();
    for (const s of allSentences) {
      const id = s.lessonId === null ? "sample" : String(s.lessonId);
      const existing = map.get(id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(id, { id, label: s.lessonTitle, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [allSentences]);

  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [viewTab, setViewTab] = useState<"dictation" | "transcript">("dictation");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [inputText, setInputText] = useState("");
  const [extraReveals, setExtraReveals] = useState(0);
  const [evaluation, setEvaluation] = useState<DictationEvaluation | null>(null);
  const [revealedFull, setRevealedFull] = useState(false);
  const [completedIds, setCompletedIds] = useState<Record<string, boolean>>({});

  // Audio controls
  const [ttsLang, setTtsLang] = useState<"en-US" | "en-GB">("en-US");
  const [ttsRate, setTtsRate] = useState(1.0);
  const [autoReplayCount, setAutoReplayCount] = useState(1);
  const [replayPauseMs, setReplayPauseMs] = useState(2500);
  const [isPlaying, setIsPlaying] = useState(false);
  const [replayProgress, setReplayProgress] = useState<number>(0);
  const [isListening, setIsListening] = useState(false);

  const replayTimerRef = useRef<number | null>(null);
  const activeRunRef = useRef(0);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const checkedInRef = useRef(false);

  const filteredSentences = useMemo(() => {
    if (sourceFilter === "all") return allSentences;
    return allSentences.filter((s) =>
      sourceFilter === "sample" ? s.lessonId === null : String(s.lessonId) === sourceFilter
    );
  }, [allSentences, sourceFilter]);

  const safeIdx = Math.min(currentIdx, Math.max(0, filteredSentences.length - 1));
  const current = filteredSentences[safeIdx] ?? null;

  const stopAudioLoop = useCallback(() => {
    activeRunRef.current += 1;
    if (replayTimerRef.current) {
      window.clearTimeout(replayTimerRef.current);
      replayTimerRef.current = null;
    }
    stopSpeaking();
    setIsPlaying(false);
    setReplayProgress(0);
  }, []);

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.abort();
    } catch {
      // ignore
    }
    recognitionRef.current = null;
    setIsListening(false);
  }, []);

  useEffect(() => {
    return () => {
      stopAudioLoop();
      stopListening();
    };
  }, [stopAudioLoop, stopListening]);

  useEffect(() => {
    stopAudioLoop();
    stopListening();
    setInputText("");
    setExtraReveals(0);
    setEvaluation(null);
    setRevealedFull(false);
  }, [safeIdx, sourceFilter, stopAudioLoop, stopListening]);

  const playSentence = useCallback(
    (rateOverride?: number, forcedRepeats?: number) => {
      if (!current || !ttsSupported) return;
      stopAudioLoop();
      const runId = activeRunRef.current;
      const totalRepeats = forcedRepeats ?? autoReplayCount;
      const rate = rateOverride ?? ttsRate;

      const stepPlay = (attempt: number) => {
        if (activeRunRef.current !== runId) return;
        setIsPlaying(true);
        setReplayProgress(attempt);
        speakText(current.en, {
          lang: ttsLang,
          rate,
          onEnd: () => {
            if (activeRunRef.current !== runId) return;
            if (attempt < totalRepeats) {
              replayTimerRef.current = window.setTimeout(() => {
                stepPlay(attempt + 1);
              }, replayPauseMs);
            } else {
              setIsPlaying(false);
              setReplayProgress(0);
            }
          },
        });
      };

      stepPlay(1);
    },
    [current, ttsSupported, stopAudioLoop, autoReplayCount, ttsRate, ttsLang, replayPauseMs]
  );

  // Keyboard shortcut: Alt + R replays audio
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === "r") {
        e.preventDefault();
        playSentence();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [playSentence]);

  const maybeCheckinStreak = useCallback(() => {
    if (checkedInRef.current) return;
    checkedInRef.current = true;
    api
      .checkinStreak()
      .then(() => onRefreshStreak())
      .catch(() => {});
  }, [onRefreshStreak]);

  const handleCheck = () => {
    if (!current) return;
    const res = evaluateDictationAttempt(current.en, inputText, extraReveals);
    setEvaluation(res);
    if (res.isExact) {
      setCompletedIds((prev) => ({ ...prev, [current.id]: true }));
      maybeCheckinStreak();
    }
  };

  const handleRevealOneMore = () => {
    if (!current) return;
    const nextExtra = extraReveals + 1;
    setExtraReveals(nextExtra);
    const res = evaluateDictationAttempt(current.en, inputText, nextExtra);
    setEvaluation(res);
  };

  const handleToggleMic = () => {
    if (!speechSupported) return;
    if (isListening) {
      stopListening();
      return;
    }
    stopAudioLoop();
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = ttsLang;
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev: any) => {
      const text = ev?.results?.[0]?.[0]?.transcript || "";
      if (text) {
        setInputText((prev) => (prev.trim() ? `${prev.trim()} ${text.trim()}` : text.trim()));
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

  const completedCount = filteredSentences.filter((s) => completedIds[s.id]).length;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="neon-hero-panel rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex items-start sm:items-center gap-gutter-md">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-light-primary/15 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-light-primary dark:text-dark-primary shrink-0">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              hearing
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Nghe Chép Chính Tả
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Nghe lại chính các câu tiếng Anh đã sửa từ bài dịch của bạn — gõ chuẩn từng mạo từ, giới từ và đuôi <code className="font-mono">-s / -ed</code>.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-label text-label-sm">
          <span className="px-3 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary tabular-nums">
            Hoàn thành: {completedCount} / {filteredSentences.length} câu
          </span>
        </div>
      </section>

      {/* Controls Bar */}
      <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-md">
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="dictation-source" className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Nguồn câu:
            </label>
            <select
              id="dictation-source"
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value);
                setCurrentIdx(0);
              }}
              className="max-w-full sm:max-w-[340px] rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5 font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="all">Tất cả nguồn ({allSentences.length} câu)</option>
              {sourceOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex p-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            <button
              type="button"
              onClick={() => setViewTab("dictation")}
              className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors ${
                viewTab === "dictation"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
              }`}
            >
              Nghe chép từng câu
            </button>
            <button
              type="button"
              onClick={() => setViewTab("transcript")}
              className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors ${
                viewTab === "transcript"
                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
              }`}
            >
              Toàn văn ({filteredSentences.length})
            </button>
          </div>
        </div>

        {/* Audio Settings */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 font-label text-label-sm">
          <div className="flex items-center gap-1.5">
            <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Giọng:</span>
            {(["en-US", "en-GB"] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setTtsLang(lang)}
                className={`px-2 py-0.5 rounded-sm border ${
                  ttsLang === lang
                    ? "bg-light-primary/15 dark:bg-dark-primary/20 border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                    : "border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                }`}
              >
                {lang === "en-US" ? "Anh-Mỹ" : "Anh-Anh"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="dict-rate" className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tốc độ:
            </label>
            <input
              id="dict-rate"
              type="range"
              min={0.7}
              max={1.3}
              step={0.1}
              value={ttsRate}
              onChange={(e) => setTtsRate(parseFloat(e.target.value))}
              className="w-20 accent-light-primary dark:accent-dark-primary"
            />
            <span className="font-mono text-light-primary dark:text-dark-primary tabular-nums">
              {ttsRate.toFixed(1)}x
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="dict-replay" className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Tự lặp:
            </label>
            <select
              id="dict-replay"
              value={autoReplayCount}
              onChange={(e) => setAutoReplayCount(Number(e.target.value))}
              className="rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant px-2 py-0.5"
            >
              <option value={1}>1 lần</option>
              <option value={2}>2 lần</option>
              <option value={3}>3 lần</option>
              <option value={5}>5 lần</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label htmlFor="dict-pause" className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Nghỉ:
            </label>
            <select
              id="dict-pause"
              value={replayPauseMs}
              onChange={(e) => setReplayPauseMs(Number(e.target.value))}
              className="rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant px-2 py-0.5"
            >
              <option value={1500}>1.5s</option>
              <option value={2500}>2.5s</option>
              <option value={4000}>4.0s</option>
            </select>
          </div>

          <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant ml-auto hidden sm:inline">
            Phím tắt: <kbd className="px-1.5 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant">Alt+R</kbd> phát lại · <kbd className="px-1.5 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant">Enter</kbd> kiểm tra
          </span>
        </div>
      </section>

      {!current ? (
        <div className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl text-center">
          Chưa có câu nào cho bộ lọc này.
        </div>
      ) : viewTab === "transcript" ? (
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-sm">
          {filteredSentences.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 font-label text-label-sm">
                  <span className="tabular-nums font-semibold text-light-primary dark:text-dark-primary">
                    #{idx + 1}
                  </span>
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    {item.lessonTitle}
                  </span>
                  {completedIds[item.id] && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      ✓ Đã chép đúng
                    </span>
                  )}
                </div>
                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface font-medium">
                  {item.en}
                </p>
                <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {item.vi}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {ttsSupported && (
                  <button
                    type="button"
                    onClick={() => speakText(item.en, { lang: ttsLang, rate: ttsRate })}
                    className="w-9 h-9 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center text-light-primary dark:text-dark-primary"
                    aria-label="Nghe câu này"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      volume_up
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCurrentIdx(idx);
                    setViewTab("dictation");
                  }}
                  className="px-3 py-1.5 rounded-md bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-label text-label-sm"
                >
                  Luyện câu này
                </button>
              </div>
            </div>
          ))}
        </section>
      ) : (
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          {/* Sentence Stepper */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-label text-label-sm">
              <span className="px-2.5 py-0.5 rounded-full bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-semibold tabular-nums">
                Câu {safeIdx + 1} / {filteredSentences.length}
              </span>
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {current.lessonTitle}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safeIdx <= 0}
                onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm disabled:opacity-45"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  arrow_back
                </span>
                Trước
              </button>
              <button
                type="button"
                disabled={safeIdx >= filteredSentences.length - 1}
                onClick={() => setCurrentIdx((i) => Math.min(filteredSentences.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm disabled:opacity-45"
              >
                Tiếp
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>
          </div>

          {/* Big Audio Player Row */}
          <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-wrap items-center justify-center sm:justify-start gap-gutter-md">
            <button
              type="button"
              disabled={!ttsSupported}
              onClick={() => (isPlaying ? stopAudioLoop() : playSentence())}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-md active:scale-95 transition-transform disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                {isPlaying ? "stop_circle" : "play_circle"}
              </span>
              <span>
                {isPlaying
                  ? `Đang phát (${replayProgress}/${autoReplayCount})`
                  : "Nghe câu này"}
              </span>
            </button>

            <button
              type="button"
              disabled={!ttsSupported}
              onClick={() => playSentence(0.75, 1)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-tertiary dark:text-dark-tertiary disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                slow_motion_video
              </span>
              Nghe chậm 0.75x
            </button>

            {!ttsSupported && (
              <p className="font-label text-label-sm text-light-error dark:text-dark-error">
                Trình duyệt chưa hỗ trợ giọng đọc TTS.
              </p>
            )}
          </div>

          {/* Input Area */}
          <div className="flex flex-col gap-2">
            <label htmlFor="dictation-input" className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Gõ lại chính xác câu tiếng Anh bạn vừa nghe:
            </label>
            <div className="flex gap-2">
              <textarea
                id="dictation-input"
                rows={3}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleCheck();
                  }
                }}
                placeholder="Type what you hear..."
                className="flex-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md font-body text-body-lg text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
              {speechSupported && (
                <button
                  type="button"
                  onClick={handleToggleMic}
                  aria-label={isListening ? "Dừng nghe mic" : "Nói để điền văn bản"}
                  className={`w-12 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                    isListening
                      ? "bg-red-500 text-white border-red-500 animate-pulse"
                      : "bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary"
                  }`}
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    {isListening ? "mic" : "mic_none"}
                  </span>
                </button>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!inputText.trim()}
              onClick={handleCheck}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg disabled:opacity-45"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                check_circle
              </span>
              Kiểm tra
            </button>
            <button
              type="button"
              onClick={handleRevealOneMore}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
            >
              <span className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary" aria-hidden="true">
                lightbulb
              </span>
              Hé lộ thêm 1 từ
            </button>
            <button
              type="button"
              onClick={() => setRevealedFull(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Xem đáp án
            </button>
            {safeIdx < filteredSentences.length - 1 && (
              <button
                type="button"
                onClick={() => setCurrentIdx((i) => Math.min(filteredSentences.length - 1, i + 1))}
                className="ml-auto inline-flex items-center gap-1 px-4 py-2.5 rounded-md text-light-primary dark:text-dark-primary font-label text-label-sm hover:bg-light-primary/10"
              >
                Bỏ qua / Câu tiếp →
              </button>
            )}
          </div>

          {/* Progressive Masked Hint Feedback */}
          {evaluation && !evaluation.isExact && !revealedFull && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-gutter-md flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-label text-label-sm">
                <span className="text-amber-800 dark:text-amber-200 font-semibold">
                  Chưa khớp hoàn toàn — đúng {evaluation.matchedWords}/{evaluation.totalWords} từ ({evaluation.accuracyPct}%)
                </span>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Gợi ý che sao (từ xanh là từ mới hé lộ):
                </span>
              </div>
              <p className="font-mono text-body-lg leading-relaxed flex flex-wrap gap-x-2 gap-y-1">
                {evaluation.wordResults.map((wr, idx) =>
                  wr.status === "correct" ? (
                    <span key={idx} className="text-light-on-surface dark:text-dark-on-surface">
                      {wr.word}
                    </span>
                  ) : wr.status === "revealed" ? (
                    <span
                      key={idx}
                      className="text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-500/15 px-1.5 rounded"
                    >
                      {wr.word}
                    </span>
                  ) : (
                    <span
                      key={idx}
                      className="text-light-on-surface-variant dark:text-dark-on-surface-variant tracking-wider"
                    >
                      {"*".repeat(Math.max(3, Math.min(8, wr.word.length)))}
                    </span>
                  )
                )}
              </p>
            </div>
          )}

          {/* Success or Full Answer Card */}
          {(evaluation?.isExact || revealedFull) && (
            <div
              className={`rounded-xl border p-gutter-md flex flex-col gap-2 ${
                evaluation?.isExact
                  ? "bg-emerald-500/10 border-emerald-500/35"
                  : "bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-outline-variant dark:border-dark-outline-variant"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`font-label text-label-lg font-semibold ${
                    evaluation?.isExact
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-light-primary dark:text-dark-primary"
                  }`}
                >
                  {evaluation?.isExact
                    ? "🎉 Chính xác 100%! Làm tốt lắm!"
                    : "Đáp án chuẩn của câu:"}
                </span>
                {safeIdx < filteredSentences.length - 1 && (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(filteredSentences.length - 1, i + 1))}
                    className="px-3.5 py-1.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
                  >
                    Sang câu tiếp →
                  </button>
                )}
              </div>
              <p className="font-body text-body-lg font-medium text-light-on-surface dark:text-dark-on-surface">
                {current.en}
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <strong>Nghĩa tiếng Việt:</strong> {current.vi}
              </p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
