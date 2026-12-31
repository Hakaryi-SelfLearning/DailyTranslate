import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api/client";
import type { Flashcard, Lesson } from "../types";
import {
  buildClozeQuestions,
  type ClozeOption,
  type ClozeQuestion,
} from "../utils/practiceData";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/tts";

interface ClozeSprintPageProps {
  lessons: Lesson[];
  onRefreshStreak: () => Promise<void>;
}

type SkillMode = "vocab" | "listening" | "speaking";
type InputMode = "mc" | "typing";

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

function normalizeAnswer(str: string): string {
  return (str || "")
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9'\s-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function deterministicShuffle<T>(items: T[], seed: number): T[] {
  const arr = [...items];
  let s = seed || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = Math.floor((s / 4294967296) * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function ClozeSprintPage({ lessons, onRefreshStreak }: ClozeSprintPageProps) {
  const ttsSupported = useMemo(() => isTtsSupported(), []);
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);

  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [skillMode, setSkillMode] = useState<SkillMode>("vocab");
  const [inputMode, setInputMode] = useState<InputMode>("mc");
  const [roundSize, setRoundSize] = useState<5 | 10 | 15>(10);
  const [runSeed, setRunSeed] = useState(1);

  const [started, setStarted] = useState(false);
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongItems, setWrongItems] = useState<ClozeQuestion[]>([]);

  const [typedAnswer, setTypedAnswer] = useState("");
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null);
  const [answerResult, setAnswerResult] = useState<{ correct: boolean; submitted: string } | null>(null);
  const [showListeningText, setShowListeningText] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [finished, setFinished] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    api
      .listFlashcards()
      .then(setFlashcards)
      .catch(() => {});
  }, []);

  const pool = useMemo(
    () => buildClozeQuestions(flashcards, lessons),
    [flashcards, lessons]
  );

  const deck = useMemo(() => {
    const shuffled = deterministicShuffle(pool, runSeed);
    return shuffled.slice(0, Math.min(roundSize, shuffled.length));
  }, [pool, runSeed, roundSize]);

  const current = deck[idx] ?? null;

  const currentOptions = useMemo<ClozeOption[]>(() => {
    if (!current) return [];
    return deterministicShuffle(
      [{ term: current.answer, meaningVi: current.meaningVi }, ...current.distractors],
      runSeed + idx * 31
    );
  }, [current, runSeed, idx]);

  const stopMic = useCallback(() => {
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
      stopSpeaking();
      stopMic();
    };
  }, [stopMic]);

  // Auto-play audio in listening mode when question loads
  useEffect(() => {
    if (!started || finished || !current) return;
    setShowListeningText(skillMode !== "listening");
    if (skillMode === "listening" && ttsSupported) {
      speakText(current.sentenceEn, { lang: "en-US", rate: 0.95 });
    }
  }, [started, finished, current, skillMode, ttsSupported]);

  const startSprint = () => {
    stopSpeaking();
    stopMic();
    setRunSeed((s) => s + 7);
    setIdx(0);
    setScore(0);
    setCombo(0);
    setCorrectCount(0);
    setWrongItems([]);
    setTypedAnswer("");
    setSelectedAnswer(null);
    setAnswerResult(null);
    setFinished(false);
    setStarted(true);
  };

  const submitAnswer = (raw: string) => {
    if (!current || answerResult) return;
    const isCorrect = normalizeAnswer(raw) === normalizeAnswer(current.answer);
    const ptsBase = inputMode === "typing" || skillMode === "speaking" ? 20 : 10;
    const nextCombo = isCorrect ? combo + 1 : 0;
    const bonus = isCorrect ? Math.min(10, nextCombo * 2) : 0;

    setSelectedAnswer(raw);
    setAnswerResult({ correct: isCorrect, submitted: raw });
    setShowListeningText(true);
    setCombo(nextCombo);

    if (isCorrect) {
      setCorrectCount((c) => c + 1);
      setScore((s) => s + ptsBase + bonus);
    } else {
      setWrongItems((prev) =>
        prev.some((w) => w.id === current.id) ? prev : [...prev, current]
      );
    }

    if (ttsSupported) {
      speakText(current.sentenceEn, { lang: "en-US", rate: 1.0 });
    }
  };

  const handleNext = () => {
    stopSpeaking();
    stopMic();
    if (idx + 1 >= deck.length) {
      setFinished(true);
      api
        .checkinStreak()
        .then(() => onRefreshStreak())
        .catch(() => {});
      return;
    }
    setIdx((i) => i + 1);
    setTypedAnswer("");
    setSelectedAnswer(null);
    setAnswerResult(null);
  };

  const handleSpeakAnswer = () => {
    if (!speechSupported || !current || answerResult) return;
    if (isListening) {
      stopMic();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "en-US";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev: any) => {
      const spoken = (ev?.results?.[0]?.[0]?.transcript || "").trim();
      if (spoken) {
        setTypedAnswer(spoken);
        submitAnswer(spoken);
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

  const accuracyPct = deck.length ? Math.round((correctCount / deck.length) * 100) : 0;

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="neon-hero-panel rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div className="flex items-start sm:items-center gap-gutter-md">
          <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-light-secondary/15 dark:bg-dark-secondary/20 border border-light-secondary/35 dark:border-dark-secondary/40 flex items-center justify-center text-light-secondary dark:text-dark-secondary shrink-0">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              quiz
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-headline text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Đục Lỗ Phản Xạ — Cloze Sprint
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Luyện điền collocation &amp; từ vựng từ chính kho thẻ nhớ của bạn theo ma trận 3 kỹ năng × 2 mức độ (kiểu Clozemaster).
            </p>
          </div>
        </div>

        <span className="px-3 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums self-start lg:self-center">
          Kho câu sẵn sàng: {pool.length} câu
        </span>
      </section>

      {/* Setup Screen */}
      {!started ? (
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
            {(
              [
                {
                  id: "vocab",
                  title: "Đọc điền từ",
                  desc: "Hiện câu có chỗ trống + nghĩa tiếng Việt.",
                  icon: "menu_book",
                },
                {
                  id: "listening",
                  title: "Nghe điền từ",
                  desc: "Ẩn chữ, nghe câu hoàn chỉnh trước khi điền.",
                  icon: "headphones",
                },
                {
                  id: "speaking",
                  title: "Nói điền từ",
                  desc: "Dùng micro đọc cụm từ còn thiếu (2× điểm).",
                  icon: "mic",
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSkillMode(opt.id)}
                className={`text-left rounded-xl p-gutter-md border flex flex-col gap-1.5 transition-all ${
                  skillMode === opt.id
                    ? "bg-light-primary/10 dark:bg-dark-primary/15 border-light-primary dark:border-dark-primary shadow-sm"
                    : "bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary/50"
                }`}
              >
                <span className="material-symbols-outlined text-headline-sm text-light-primary dark:text-dark-primary" aria-hidden="true">
                  {opt.icon}
                </span>
                <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  {opt.title}
                </span>
                <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {opt.desc}
                </span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex flex-wrap items-center gap-4">
              {skillMode !== "speaking" && (
                <div className="flex items-center gap-2 font-label text-label-sm">
                  <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Mức độ:</span>
                  <button
                    type="button"
                    onClick={() => setInputMode("mc")}
                    className={`px-3 py-1.5 rounded-md border ${
                      inputMode === "mc"
                        ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent"
                        : "border-light-outline-variant dark:border-dark-outline-variant"
                    }`}
                  >
                    Trắc nghiệm 4 đáp án (1×)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode("typing")}
                    className={`px-3 py-1.5 rounded-md border ${
                      inputMode === "typing"
                        ? "bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary border-transparent"
                        : "border-light-outline-variant dark:border-dark-outline-variant"
                    }`}
                  >
                    Tự gõ đáp án (2×)
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2 font-label text-label-sm">
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">Số câu:</span>
                {([5, 10, 15] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setRoundSize(sz)}
                    className={`px-3 py-1.5 rounded-md border tabular-nums ${
                      roundSize === sz
                        ? "bg-light-primary/15 dark:bg-dark-primary/20 border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary"
                        : "border-light-outline-variant dark:border-dark-outline-variant"
                    }`}
                  >
                    {sz} câu
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={startSprint}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-md active:scale-95 transition-transform"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                play_arrow
              </span>
              Bắt đầu Sprint
            </button>
          </div>
        </section>
      ) : finished ? (
        /* Summary Screen */
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="text-center flex flex-col items-center gap-2">
            <span className="material-symbols-outlined text-display-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
              emoji_events
            </span>
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Hoàn thành lượt Cloze Sprint!
            </h2>
            <div className="flex flex-wrap justify-center gap-3 pt-2 font-label text-label-lg tabular-nums">
              <span className="px-4 py-1.5 rounded-full bg-light-primary/15 text-light-primary dark:text-dark-primary">
                Điểm: {score}
              </span>
              <span className="px-4 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                Chính xác: {correctCount}/{deck.length} ({accuracyPct}%)
              </span>
            </div>
          </div>

          {wrongItems.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                Các cụm cần ôn kỹ ({wrongItems.length}):
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {wrongItems.map((w) => (
                  <div
                    key={w.id}
                    className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1"
                  >
                    <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary font-semibold">
                      {w.answer}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {w.meaningVi}
                    </span>
                    <span className="font-body text-label-sm italic text-light-on-surface dark:text-dark-on-surface">
                      “{w.sentenceEn}”
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => setStarted(false)}
              className="px-5 py-2.5 rounded-md border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
            >
              Đổi chế độ
            </button>
            <button
              type="button"
              onClick={startSprint}
              className="px-6 py-2.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-sm"
            >
              Chơi lượt mới
            </button>
          </div>
        </section>
      ) : current ? (
        /* Active Sprint Card */
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          {/* HUD Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 font-label text-label-sm tabular-nums">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-full bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary font-semibold">
                Câu {idx + 1} / {deck.length}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold">
                🔥 Combo: {combo}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high">
                Điểm: {score}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                stopMic();
                setStarted(false);
              }}
              className="text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary"
            >
              Thoát lượt chơi
            </button>
          </div>

          <div className="w-full h-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high overflow-hidden">
            <div
              className="h-full bg-light-primary dark:bg-dark-primary transition-all duration-300"
              style={{ width: `${Math.round(((idx + (answerResult ? 1 : 0)) / deck.length) * 100)}%` }}
            />
          </div>

          {/* Prompt Area */}
          <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col items-center text-center gap-3">
            <div className="flex items-center gap-2">
              {ttsSupported && (
                <button
                  type="button"
                  onClick={() => speakText(current.sentenceEn, { lang: "en-US", rate: 0.95 })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary font-label text-label-sm"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    volume_up
                  </span>
                  Nghe câu
                </button>
              )}
              {skillMode === "listening" && !showListeningText && (
                <button
                  type="button"
                  onClick={() => setShowListeningText(true)}
                  className="px-3.5 py-1.5 rounded-full border border-dashed border-light-primary/50 text-light-primary dark:text-dark-primary font-label text-label-sm"
                >
                  Hiện câu tiếng Anh
                </button>
              )}
            </div>

            {showListeningText ? (
              <p className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface leading-relaxed max-w-2xl">
                {answerResult ? (
                  current.sentenceEn
                ) : (
                  <>
                    {current.blankedEn.split("____")[0]}
                    <span className="inline-block min-w-[110px] border-b-2 border-light-primary dark:border-dark-primary text-light-primary dark:text-dark-primary px-2 mx-1 font-mono">
                      _____
                    </span>
                    {current.blankedEn.split("____").slice(1).join("____")}
                  </>
                )}
              </p>
            ) : (
              <p className="font-body text-body-md italic text-light-on-surface-variant dark:text-dark-on-surface-variant">
                🎧 Đang ẩn câu để luyện nghe — bấm “Nghe câu” nếu muốn nghe lại.
              </p>
            )}

            <p className="font-body text-body-md text-light-secondary dark:text-dark-secondary font-medium">
              Nghĩa gợi ý: “{current.meaningVi}”
              {current.pos ? ` (${current.pos})` : ""}
            </p>
          </div>

          {/* Input Modes */}
          {skillMode === "speaking" && !answerResult ? (
            <div className="flex flex-col items-center gap-3">
              {speechSupported ? (
                <button
                  type="button"
                  onClick={handleSpeakAnswer}
                  className={`inline-flex items-center gap-2 px-6 py-3.5 rounded-full font-label text-label-lg shadow-md transition-all ${
                    isListening
                      ? "bg-red-500 text-white animate-pulse"
                      : "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                  }`}
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    {isListening ? "mic" : "mic_none"}
                  </span>
                  {isListening ? "Đang nghe..." : "Bấm mic đọc cụm còn thiếu"}
                </button>
              ) : (
                <p className="font-label text-label-sm text-amber-600 dark:text-amber-300">
                  Trình duyệt chưa hỗ trợ nhận diện giọng nói — hãy gõ đáp án bên dưới.
                </p>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (typedAnswer.trim()) submitAnswer(typedAnswer);
                }}
                className="flex gap-2 w-full max-w-md"
              >
                <input
                  type="text"
                  value={typedAnswer}
                  onChange={(e) => setTypedAnswer(e.target.value)}
                  placeholder="Hoặc gõ đáp án..."
                  className="flex-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md"
                />
                <button
                  type="submit"
                  disabled={!typedAnswer.trim()}
                  className="px-4 py-2 rounded-md bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary font-label text-label-sm disabled:opacity-45"
                >
                  Nộp
                </button>
              </form>
            </div>
          ) : inputMode === "typing" && !answerResult ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (typedAnswer.trim()) submitAnswer(typedAnswer);
              }}
              className="flex flex-col sm:flex-row gap-2 max-w-xl w-full mx-auto"
            >
              <input
                type="text"
                autoFocus
                value={typedAnswer}
                onChange={(e) => setTypedAnswer(e.target.value)}
                placeholder="Gõ từ hoặc collocation còn thiếu..."
                className="flex-1 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-4 py-3 font-body text-body-lg focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
              <button
                type="submit"
                disabled={!typedAnswer.trim()}
                className="px-6 py-3 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg disabled:opacity-45"
              >
                Kiểm tra
              </button>
            </form>
          ) : (
            /* 4-option multiple choice & Post-answer Distractor Contrast */
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
              {currentOptions.map((opt) => {
                const isTarget =
                  normalizeAnswer(opt.term) === normalizeAnswer(current.answer);
                const isPicked =
                  selectedAnswer !== null &&
                  normalizeAnswer(opt.term) === normalizeAnswer(selectedAnswer);

                let cardStyle =
                  "bg-light-surface-container-low dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary";
                if (answerResult) {
                  if (isTarget) {
                    cardStyle =
                      "bg-emerald-500/15 border-emerald-500 text-emerald-900 dark:text-emerald-100";
                  } else if (isPicked && !isTarget) {
                    cardStyle = "bg-red-500/15 border-red-500 text-red-900 dark:text-red-100";
                  } else {
                    cardStyle =
                      "bg-light-surface-container-low/60 dark:bg-dark-surface-container-low/50 border-light-outline-variant/60 opacity-85";
                  }
                }

                return (
                  <button
                    key={opt.term}
                    type="button"
                    disabled={Boolean(answerResult)}
                    onClick={() => submitAnswer(opt.term)}
                    className={`rounded-xl border p-gutter-md text-left flex flex-col gap-1 transition-all ${cardStyle}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-md font-semibold">
                        {opt.term}
                      </span>
                      {answerResult && isTarget && (
                        <span className="font-label text-label-sm font-semibold text-emerald-700 dark:text-emerald-300">
                          ✓ Đúng
                        </span>
                      )}
                      {answerResult && isPicked && !isTarget && (
                        <span className="font-label text-label-sm font-semibold text-red-700 dark:text-red-300">
                          ✗ Sai
                        </span>
                      )}
                    </div>
                    {answerResult && (
                      <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Nghĩa: {opt.meaningVi}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Post-Answer Footer */}
          {answerResult && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
              <p
                className={`font-label text-label-lg font-semibold ${
                  answerResult.correct
                    ? "text-emerald-700 dark:text-emerald-300"
                    : "text-red-600 dark:text-red-300"
                }`}
              >
                {answerResult.correct
                  ? "🎉 Chính xác! +điểm combo"
                  : `Đáp án đúng là “${current.answer}”`}
              </p>
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg"
              >
                <span>{idx + 1 >= deck.length ? "Xem tổng kết" : "Câu tiếp theo"}</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
