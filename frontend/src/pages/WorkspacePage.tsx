import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Layers,
  Sparkles,
  Square,
  UploadCloud,
  Volume2,
} from "lucide-react";
import { api } from "../api/client";
import { HuggingFrameCat, PawBadgeIcon, ReadingCat, StudyCatMascot } from "../components/CartoonCats";
import { FocusTimer } from "../components/FocusTimer";
import { SolutionVocabText } from "../components/SolutionVocabText";
import { Chips, LiquidTabs, PromptComposer, SlingSlider, TaskCard } from "../components/pin-ui";
import type { Flashcard, Lesson, MqmError, ScoreSummary, StreakInfo } from "../types";
import { alignSentenceByIndex } from "../utils/sentenceAlign";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/tts";
import "./WorkspacePage.css";

type ScaffoldingLevel = "full" | "vocab_only" | "hidden";

interface WorkspacePageProps {
  lessons: Lesson[];
  selectedLessonId: number | null;
  onSelectLesson: (id: number) => void;
  onRefreshLessons: () => Promise<void>;
  onGoToFlashcards: () => void;
  streak: StreakInfo | null;
  onRefreshStreak: () => Promise<void>;
  onOpenCalendar: () => void;
}

export function WorkspacePage({
  lessons,
  selectedLessonId,
  onSelectLesson,
  onRefreshLessons,
  onGoToFlashcards,
  streak,
  onRefreshStreak,
  onOpenCalendar,
}: WorkspacePageProps) {
  const reduced = useReducedMotion();
  const lesson = useMemo(
    () => lessons.find((l) => l.id === selectedLessonId) ?? lessons[0] ?? null,
    [lessons, selectedLessonId]
  );

  const [scaffoldingLevel, setScaffoldingLevel] = useState<ScaffoldingLevel>("full");
  const [hintTab, setHintTab] = useState<"vocab" | "grammar">("vocab");
  const [draftText, setDraftText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Feature 3: Sentence Focus Mode (default: sentence)
  const [focusMode, setFocusMode] = useState<"paragraph" | "sentence">(() => {
    try {
      return localStorage.getItem("dt_focus_mode") === "paragraph" ? "paragraph" : "sentence";
    } catch {
      return "sentence";
    }
  });
  const [activeSentenceIdx, setActiveSentenceIdx] = useState(0);

  // Feature 1: TTS & Shadowing
  const [ttsLang, setTtsLang] = useState<"en-US" | "en-GB">("en-US");
  const [ttsRate, setTtsRate] = useState<number>(1.0);
  const [speakingTarget, setSpeakingTarget] = useState<"draft" | "polish" | "reference" | null>(null);
  const isSpeakingDraft = speakingTarget === "draft";

  // Feature 2: Quick Save Flashcards from hints & generated solutions
  const [savedHintKeys, setSavedHintKeys] = useState<Record<string, boolean>>({});
  const [savedFlashcards, setSavedFlashcards] = useState<Flashcard[]>([]);
  const [rightPaneTab, setRightPaneTab] = useState<"editor" | "history">("editor");

  // D2R state for current lesson (Step 2 only)
  const [round2Result, setRound2Result] = useState<{
    remaining_errors: MqmError[];
    score: ScoreSummary;
    native_polish: string;
    reference_translation: string;
    saved_cards: Flashcard[];
    fromParagraph?: boolean;
    alignmentExact?: boolean;
  } | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const sentences = useMemo(() => {
    if (!lesson?.raw_text) return [];
    return lesson.raw_text
      .split(/(?<=[.!?…])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [lesson?.raw_text]);

  const lastSavedLessonRef = useRef<number | null>(null);

  // Restore matching draft and Round 1 / Round 2 history for current lesson + mode + sentence
  useEffect(() => {
    if (!lesson) return;
    setErrorMsg(null);
    setSyncMessage(null);
    setSavedHintKeys({});
  }, [lesson?.id]);

  useEffect(() => {
    let active = true;
    api
      .listFlashcards()
      .then((cards) => {
        if (active) setSavedFlashcards(cards);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [lesson?.id]);

  useEffect(() => {
    stopSpeaking();
    setSpeakingTarget(null);
  }, [lesson?.id, focusMode, activeSentenceIdx]);

  useEffect(() => {
    try {
      localStorage.setItem("dt_focus_mode", focusMode);
    } catch {
      // Ignore storage errors
    }
  }, [focusMode]);

  useEffect(() => {
    if (!lesson) return;
    try {
      if (lastSavedLessonRef.current !== lesson.id) {
        const savedIdx = Number(localStorage.getItem(`dt_sentence_idx_${lesson.id}`));
        const maxIdx = Math.max(0, sentences.length - 1);
        const restoredIdx =
          Number.isInteger(savedIdx) && savedIdx >= 0 ? Math.min(savedIdx, maxIdx) : 0;
        lastSavedLessonRef.current = lesson.id;
        setActiveSentenceIdx(restoredIdx);
      } else {
        localStorage.setItem(`dt_sentence_idx_${lesson.id}`, String(activeSentenceIdx));
      }
    } catch {
      // Ignore storage errors
    }
  }, [lesson?.id, activeSentenceIdx, sentences.length]);

  useEffect(() => {
    if (!lesson) return;
    const currentSent = focusMode === "sentence" ? (sentences[activeSentenceIdx] ?? "").trim() : "";
    const matchingAttempts = lesson.attempts.filter((a) => {
      const aSent = (a.target_sentence ?? "").trim();
      return focusMode === "sentence" ? aSent === currentSent : aSent === "";
    });

    const storageKey =
      focusMode === "sentence"
        ? `dt_draft_${lesson.id}_s_${activeSentenceIdx}`
        : `dt_draft_${lesson.id}`;
    const savedLocal = localStorage.getItem(storageKey);
    const latestMatch = matchingAttempts[matchingAttempts.length - 1];
    const r2 = [...matchingAttempts].reverse().find((a) => a.round === 2);

    if (r2 || focusMode === "paragraph") {
      setDraftText(savedLocal ?? latestMatch?.user_translation ?? "");
      setRound2Result(
        r2
          ? {
              remaining_errors: r2.mqm_errors,
              score: r2.score_summary,
              native_polish: r2.native_polish || "",
              reference_translation: r2.reference_translation || "",
              saved_cards: [],
              fromParagraph: false,
            }
          : null
      );
      return;
    }

    // Priority 2 (Sentence mode fallback): align completed full-paragraph Round 2 attempt per sentence
    const paragraphR2 = [...lesson.attempts]
      .reverse()
      .find((a) => a.round === 2 && !(a.target_sentence ?? "").trim());

    if (!paragraphR2) {
      setDraftText(savedLocal ?? latestMatch?.user_translation ?? "");
      setRound2Result(null);
      return;
    }

    const alignedUser = alignSentenceByIndex(
      paragraphR2.user_translation || "",
      sentences.length,
      activeSentenceIdx
    );
    const alignedPolish = alignSentenceByIndex(
      paragraphR2.native_polish || "",
      sentences.length,
      activeSentenceIdx
    );
    const alignedRef = alignSentenceByIndex(
      paragraphR2.reference_translation || "",
      sentences.length,
      activeSentenceIdx
    );

    setDraftText(savedLocal ?? latestMatch?.user_translation ?? alignedUser.sentence);

    const userSentLower = alignedUser.sentence.toLowerCase();
    const matchedErrors = userSentLower
      ? paragraphR2.mqm_errors.filter((err) => {
          const span = (err.span_error || "").trim().toLowerCase();
          return Boolean(span) && userSentLower.includes(span);
        })
      : [];

    setRound2Result({
      remaining_errors: matchedErrors,
      score: paragraphR2.score_summary,
      native_polish: alignedPolish.sentence,
      reference_translation: alignedRef.sentence,
      saved_cards: [],
      fromParagraph: true,
      alignmentExact:
        (!paragraphR2.native_polish || alignedPolish.isExactMatch) &&
        (!paragraphR2.reference_translation || alignedRef.isExactMatch),
    });
  }, [lesson, focusMode, activeSentenceIdx, sentences]);

  const handleDraftChange = (val: string) => {
    setDraftText(val);
    if (lesson) {
      const key =
        focusMode === "sentence"
          ? `dt_draft_${lesson.id}_s_${activeSentenceIdx}`
          : `dt_draft_${lesson.id}`;
      localStorage.setItem(key, val);
    }
  };

  const enWordCount = useMemo(() => {
    const trimmed = draftText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [draftText]);

  const last7Days = useMemo(() => {
    const base = streak?.today ? new Date(streak.today + "T00:00:00") : new Date();
    const items: Array<{ dateStr: string; label: string; isToday: boolean }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(base);
      d.setDate(base.getDate() - i);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      items.push({
        dateStr: `${yyyy}-${mm}-${dd}`,
        label: `${d.getDate()}/${d.getMonth() + 1}`,
        isToday: i === 0,
      });
    }
    return items;
  }, [streak?.today]);

  const focusTabItems = useMemo(
    () => [
      { id: "paragraph", label: "Cả đoạn" },
      { id: "sentence", label: "Từng câu" },
    ],
    []
  );

  const hintTabItems = useMemo(() => {
    const items = [
      {
        id: "vocab",
        label: "Collocations & CEFR",
        badge: lesson?.vocab_hints.length ?? 0,
      },
    ];
    if (scaffoldingLevel === "full") {
      items.push({
        id: "grammar",
        label: "Khung câu ngữ pháp",
        badge: lesson?.grammar_hints.length ?? 0,
      });
    }
    return items;
  }, [lesson?.vocab_hints.length, lesson?.grammar_hints.length, scaffoldingLevel]);

  const rightTabItems = useMemo(
    () => [
      { id: "editor", label: "Làm bài hiện tại" },
      { id: "history", label: "Lịch sử đã sửa", badge: lesson?.attempts.length ?? 0 },
    ],
    [lesson?.attempts.length]
  );

  const scaffoldingChipItems = useMemo(
    () => [
      { id: "full", label: "Đầy đủ", icon: <Eye size={14} aria-hidden="true" /> },
      { id: "vocab_only", label: "Chỉ từ vựng" },
      { id: "hidden", label: "Thử thách", icon: <EyeOff size={14} aria-hidden="true" /> },
    ],
    []
  );

  const ttsLangChipItems = useMemo(
    () => [
      { id: "en-US", label: "Giọng Mỹ (US)" },
      { id: "en-GB", label: "Giọng Anh (UK)" },
    ],
    []
  );

  const currentStep = round2Result ? 2 : 1;
  const catMood = round2Result ? "celebrate" : "idle";
  const studiedSet = new Set(streak?.studied_dates ?? []);

  const handleRound2Submit = async () => {
    if (!lesson || !draftText.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    const targetSentence = focusMode === "sentence" ? sentences[activeSentenceIdx] : undefined;
    try {
      const res = await api.reviseRound2(lesson.id, draftText, targetSentence);
      setRound2Result({
        remaining_errors: res.remaining_errors,
        score: res.score,
        native_polish: res.native_polish || "",
        reference_translation: res.reference_translation || "",
        saved_cards: res.saved_cards ?? [],
      });
      if (res.saved_cards?.length) {
        setSavedFlashcards((prev) => {
          const existingIds = new Set(prev.map((c) => c.id));
          const fresh = res.saved_cards.filter((c) => !existingIds.has(c.id));
          return [...fresh, ...prev];
        });
      }
      await onRefreshLessons();
      await onRefreshStreak();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi chấm bản sửa Lượt 2");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncCards = async (cardIds: number[]) => {
    setSyncMessage(null);
    try {
      const res = await api.ankiSync(cardIds.length ? cardIds : undefined);
      setSyncMessage(res.message || `Đã đẩy ${res.synced_count} thẻ sang AnkiConnect!`);
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : "Không thể đồng bộ Anki.");
    }
  };

  const handleSaveSolutionFlashcard = async (payload: {
    lesson_id: number;
    front_vi: string;
    back_en: string;
    note: string;
  }): Promise<Flashcard> => {
    const created = await api.createFlashcard(payload);
    setSavedFlashcards((prev) => {
      if (prev.some((c) => c.id === created.id)) return prev;
      return [created, ...prev];
    });
    return created;
  };

  const handleQuickSaveHint = async (
    key: string,
    frontVi: string,
    backEn: string,
    note: string
  ) => {
    if (!lesson || savedHintKeys[key]) return;
    try {
      const created = await handleSaveSolutionFlashcard({
        lesson_id: lesson.id,
        front_vi: frontVi,
        back_en: backEn,
        note,
      });
      setSavedHintKeys((prev) => ({ ...prev, [key]: true }));
      if (created.already_exists) {
        setSavedHintKeys((prev) => ({ ...prev, [key]: true }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu thẻ nhanh.");
    }
  };

  const handleToggleSpeak = (
    target: "draft" | "polish" | "reference",
    text: string,
    rateOverride?: number
  ) => {
    if (speakingTarget === target && rateOverride === undefined) {
      stopSpeaking();
      setSpeakingTarget(null);
      return;
    }
    if (!text.trim()) return;
    speakText(text, {
      lang: ttsLang,
      rate: rateOverride ?? ttsRate,
      onStart: () => setSpeakingTarget(target),
      onEnd: () => setSpeakingTarget((curr) => (curr === target ? null : curr)),
    });
  };

  const handleToggleSpeakDraft = () => {
    handleToggleSpeak("draft", draftText);
  };

  if (!lesson) {
    return (
      <div className="card" style={{ padding: 36, textAlign: "center" }}>
        <h2>Chưa có bài học nào</h2>
        <p style={{ color: "var(--color-text-muted)" }}>
          Hãy sang tab <strong>Kho Bài Học</strong> để tải bài từ RSS hoặc dán văn bản tiếng Việt của bạn.
        </p>
      </div>
    );
  }

  const ttsAvailable = isTtsSupported();
  const activeHintTab = scaffoldingLevel === "full" ? hintTab : "vocab";
  const avgScore = round2Result
    ? Math.round(
        ((round2Result.score.accuracy_score ?? 85) + (round2Result.score.fluency_score ?? 85)) / 2
      )
    : 0;

  return (
    <div>
      {/* Mascot + 7-Day Mini Streak + Mini Focus Timer */}
      <div className="workspace-grid" style={{ marginBottom: 14, alignItems: "stretch" }}>
        <StudyCatMascot mood={catMood} />

        <div className="ws-top-controls">
          <div className="card ws-streak-bar">
            <div className="mini-streak-strip" aria-label="Lịch học 7 ngày gần nhất">
              {last7Days.map((item) => {
                const studied = studiedSet.has(item.dateStr);
                return (
                  <div
                    key={item.dateStr}
                    className={`mini-day-pill ${studied ? "studied" : ""} ${item.isToday ? "today" : ""}`}
                    title={studied ? `${item.dateStr}: Đã học` : item.dateStr}
                  >
                    <span>{item.label}</span>
                    {studied ? <PawBadgeIcon size={13} /> : <span style={{ opacity: 0.35 }}>•</span>}
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="btn btn-amber"
              style={{ padding: "7px 12px", fontSize: "0.82rem" }}
              onClick={onOpenCalendar}
            >
              <CalendarDays size={15} aria-hidden="true" />
              <span>Mở tờ lịch</span>
            </button>
          </div>

          <FocusTimer />
        </div>
      </div>

      {/* Top Lesson Selector Bar */}
      <div className="card ws-lesson-bar">
        <div className="ws-lesson-select-wrap">
          <label htmlFor="lesson-select" className="form-label" style={{ margin: 0 }}>
            Bài đang luyện:
          </label>
          <select
            id="lesson-select"
            className="form-select"
            value={lesson.id}
            onChange={(e) => onSelectLesson(Number(e.target.value))}
            style={{ minWidth: 280, maxWidth: 460 }}
          >
            {lessons.map((item) => (
              <option key={item.id} value={item.id}>
                [{item.word_count} từ] {item.title}
              </option>
            ))}
          </select>
        </div>

        <div className="ws-lesson-badges">
          <span className="badge badge-orange">{lesson.topic_domain || "Đời sống"}</span>
          <span className="badge badge-yellow">Văn phong: {lesson.topic_register}</span>
          <span className="badge badge-neutral">{lesson.word_count} từ tiếng Việt đã tách</span>
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      <div className="workspace-grid">
        {/* LEFT PANE: Vietnamese Passage & Scaffolding */}
        <section className="card" style={{ padding: 22 }} aria-label="Văn bản gốc và giàn giáo gợi ý">
          <div className="ws-pane-head">
            <div>
              <h1 style={{ fontSize: "1.25rem", margin: "0 0 6px" }}>{lesson.title}</h1>
              <div style={{ fontSize: "0.84rem", color: "var(--color-text-muted)" }}>
                Tác giả: <strong>{lesson.author}</strong> • Nguồn:{" "}
                {lesson.source_url ? (
                  <a href={lesson.source_url} target="_blank" rel="noreferrer">
                    {lesson.source_name}
                  </a>
                ) : (
                  lesson.source_name
                )}
              </div>
            </div>

            {/* Feature 3: Sentence Focus Toggle -> LiquidTabs */}
            <LiquidTabs
              items={focusTabItems}
              value={focusMode}
              onChange={(id) => setFocusMode(id as "paragraph" | "sentence")}
              layoutId="workspace-focus-tabs"
              size="sm"
              ariaLabel="Chế độ đọc đoạn văn"
            />
          </div>

          {focusMode === "paragraph" ? (
            <div className="passage-text">{lesson.raw_text}</div>
          ) : (
            <div>
              <div className="sentence-focus-list">
                {sentences.map((sent, idx) => {
                  const sentAttempts = lesson.attempts.filter(
                    (a) => (a.target_sentence ?? "").trim() === sent.trim()
                  );
                  const latestRound2 = [...sentAttempts].reverse().find((a) => a.round === 2);
                  const latestAny = sentAttempts[sentAttempts.length - 1];
                  const isDone = Boolean(latestAny);
                  const isActive = idx === activeSentenceIdx;
                  const savedDisplay =
                    latestRound2?.native_polish ||
                    latestAny?.user_translation ||
                    "";

                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`sentence-focus-item ${isDone ? "done" : ""} ${isActive ? "active" : ""}`}
                      onClick={() => setActiveSentenceIdx(idx)}
                    >
                      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                        <div>
                          <span
                            className={`ws-sentence-num ${
                              isActive ? "ws-sentence-num--active" : isDone ? "ws-sentence-num--done" : ""
                            }`}
                          >
                            [{idx + 1}]
                          </span>
                          <span>{sent}</span>
                        </div>
                        {isDone && (
                          <span className="badge badge-success" style={{ fontSize: "0.7rem", padding: "1px 7px", whiteSpace: "nowrap" }}>
                            {latestRound2 ? "✓ Đã xong" : "✓ Lượt 1"}
                          </span>
                        )}
                      </div>

                      {savedDisplay && (
                        <div className="sentence-saved-answer">
                          <strong>{latestRound2?.native_polish ? "Đáp án đã sửa:" : "Bản dịch đã lưu:"}</strong>{" "}
                          {savedDisplay}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="ws-sentence-nav">
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                  disabled={activeSentenceIdx <= 0}
                  onClick={() => setActiveSentenceIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft size={14} aria-hidden="true" /> Câu trước
                </button>
                <span style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--color-text-muted)" }}>
                  Câu {Math.min(activeSentenceIdx + 1, sentences.length)} / {sentences.length}
                </span>
                <button
                  type="button"
                  className="btn btn-amber"
                  style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                  disabled={activeSentenceIdx >= sentences.length - 1}
                  onClick={() => setActiveSentenceIdx((i) => Math.min(sentences.length - 1, i + 1))}
                >
                  Câu tiếp <ChevronRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Scaffolding Controls -> Chips */}
          <div className="ws-scaffolding-head">
            <h2 className="ws-scaffolding-title">
              <ReadingCat />
              <BookMarked size={18} color="var(--color-primary)" aria-hidden="true" />
              <span>Giàn giáo gợi ý (Scaffolding)</span>
            </h2>

            <Chips
              mode="single"
              size="sm"
              ariaLabel="Mức độ giàn giáo gợi ý"
              value={scaffoldingLevel}
              onChange={(val) => {
                if (!val) return;
                const next = val as ScaffoldingLevel;
                setScaffoldingLevel(next);
                if (next === "vocab_only" && hintTab === "grammar") {
                  setHintTab("vocab");
                }
              }}
              items={scaffoldingChipItems}
            />
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {scaffoldingLevel === "hidden" ? (
              <motion.div
                key="scaffolding-hidden"
                className="ws-challenge-box"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={reduced ? { duration: 0 } : { duration: 0.2 }}
              >
                Đang bật chế độ <strong>Thử thách</strong> (giảm giàn giáo). Bạn hãy tự truy xuất từ vựng và cấu trúc câu trước khi mở lại gợi ý nếu cần!
              </motion.div>
            ) : (
              <motion.div
                key="scaffolding-visible"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                transition={reduced ? { duration: 0 } : { duration: 0.2 }}
              >
                <div className="scaffolding-tabs">
                  <LiquidTabs
                    items={hintTabItems}
                    value={activeHintTab}
                    onChange={(id) => setHintTab(id as "vocab" | "grammar")}
                    layoutId="workspace-hint-tabs"
                    size="sm"
                    ariaLabel="Loại gợi ý"
                  />
                </div>

                {activeHintTab === "vocab" && (
                  <div>
                    {lesson.vocab_hints.map((vh, i) => {
                      const saveKey = `vocab-${lesson.id}-${i}`;
                      const isSavedInBank = savedFlashcards.some((c) => {
                        const cardKey = c.back_en.trim().toLowerCase();
                        return vh.en_suggestion
                          .split("/")
                          .some((part) => part.trim().toLowerCase() === cardKey);
                      });
                      const isSaved = Boolean(savedHintKeys[saveKey]) || isSavedInBank;
                      return (
                        <div key={i} className="hint-card">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <strong style={{ color: "var(--color-text)" }}>{vh.vi_phrase}</strong>
                            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                              <span className="badge badge-neutral">{vh.pos}</span>
                              <span className="badge badge-orange">CEFR {vh.cefr_sense}</span>
                              <Chips
                                mode="single"
                                size="sm"
                                className={`ws-save-chip ${isSaved ? "ws-save-chip--saved" : ""}`}
                                ariaLabel={`Lưu thẻ ${vh.vi_phrase}`}
                                value={isSaved ? saveKey : null}
                                onChange={() => {
                                  if (!isSaved) {
                                    handleQuickSaveHint(
                                      saveKey,
                                      vh.vi_phrase,
                                      vh.en_suggestion,
                                      vh.collocation_note
                                    );
                                  }
                                }}
                                items={[
                                  {
                                    id: saveKey,
                                    label: isSaved ? "Đã lưu" : "Lưu thẻ",
                                    icon: isSaved ? (
                                      <BookmarkCheck size={13} aria-hidden="true" />
                                    ) : (
                                      <BookmarkPlus size={13} aria-hidden="true" />
                                    ),
                                  },
                                ]}
                              />
                            </div>
                          </div>

                          <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 700, color: "var(--color-primary-hover)" }}>
                              → {vh.en_suggestion}
                            </span>
                            {ttsAvailable && (
                              <button
                                type="button"
                                className="btn btn-outline"
                                style={{ padding: "2px 7px", fontSize: "0.74rem" }}
                                title="Nghe phát âm cụm từ này"
                                onClick={() => speakText(vh.en_suggestion.split("/")[0], { lang: ttsLang, rate: ttsRate })}
                              >
                                <Volume2 size={13} aria-hidden="true" />
                                <span>Nghe</span>
                              </button>
                            )}
                          </div>

                          <div style={{ marginTop: 4, fontSize: "0.85rem", color: "var(--color-text-muted)" }}>
                            {vh.collocation_note}
                          </div>
                          {vh.example_en && (
                            <div style={{ marginTop: 5, fontSize: "0.83rem", fontStyle: "italic", color: "var(--color-text-subtle)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span>Ví dụ: "{vh.example_en}"</span>
                              {ttsAvailable && (
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  style={{ padding: "1px 6px", fontSize: "0.72rem" }}
                                  title="Nghe câu ví dụ"
                                  onClick={() => speakText(vh.example_en, { lang: ttsLang, rate: ttsRate })}
                                >
                                  <Volume2 size={12} aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {activeHintTab === "grammar" && scaffoldingLevel === "full" && (
                  <div>
                    {lesson.grammar_hints.map((gh, i) => {
                      const saveKey = `gram-${lesson.id}-${i}`;
                      const isSaved = Boolean(savedHintKeys[saveKey]);
                      return (
                        <div key={i} className="grammar-card">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span className="badge badge-orange">{gh.grammar_point}</span>
                            <Chips
                              mode="single"
                              size="sm"
                              className={`ws-save-chip ${isSaved ? "ws-save-chip--saved" : ""}`}
                              ariaLabel={`Lưu thẻ ${gh.grammar_point}`}
                              value={isSaved ? saveKey : null}
                              onChange={() => {
                                if (!isSaved) {
                                  handleQuickSaveHint(
                                    saveKey,
                                    gh.vi_trigger_sentence,
                                    gh.structure_frame,
                                    `${gh.grammar_point}: ${gh.usage_tip}`
                                  );
                                }
                              }}
                              items={[
                                {
                                  id: saveKey,
                                  label: isSaved ? "Đã lưu" : "Lưu thẻ",
                                  icon: isSaved ? (
                                    <BookmarkCheck size={13} aria-hidden="true" />
                                  ) : (
                                    <BookmarkPlus size={13} aria-hidden="true" />
                                  ),
                                },
                              ]}
                            />
                          </div>
                          <div style={{ marginTop: 6, fontSize: "0.86rem", color: "var(--color-text-muted)" }}>
                            Câu gốc: <em>"{gh.vi_trigger_sentence}"</em>
                          </div>
                          <code className="frame-code">{gh.structure_frame}</code>
                          <div style={{ fontSize: "0.85rem", color: "var(--color-text)" }}>{gh.usage_tip}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* RIGHT PANE: Translation Editor & D2R Feedback */}
        <section className="card workspace-editor-sticky" style={{ padding: 22 }} aria-label="Không gian dịch và chấm lỗi D2R">
          {/* Mode Switcher: Làm bài vs Lịch sử đã sửa -> LiquidTabs */}
          <div className="ws-right-tabs-wrap">
            <LiquidTabs
              items={rightTabItems}
              value={rightPaneTab}
              onChange={(id) => setRightPaneTab(id as "editor" | "history")}
              layoutId="workspace-right-tabs"
              size="sm"
              ariaLabel="Chế độ khung làm bài"
            />
          </div>

          {rightPaneTab === "history" ? (
            <div>
              {lesson.attempts.length === 0 ? (
                <div style={{ padding: 24, textAlign: "center", color: "var(--color-text-muted)", fontSize: "0.92rem" }}>
                  Bài này chưa có lịch sử chấm nào. Hãy viết bản dịch và bấm Lượt 1 hoặc Lượt 2!
                </div>
              ) : (
                <div className="ws-history-list">
                  {[...lesson.attempts].reverse().map((att) => {
                    const isSentence = Boolean(att.target_sentence?.trim());
                    return (
                      <div
                        key={att.id}
                        className={`ws-history-card ${att.round === 2 ? "ws-history-card--r2" : ""}`}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            <span className={`badge ${att.round === 2 ? "badge-success" : "badge-yellow"}`}>
                              {att.round === 2 ? "Lượt 2 • Hoàn thành" : "Lượt 1 • Chẩn đoán"}
                            </span>
                            <span className="badge badge-orange">
                              {isSentence ? "Từng câu" : "Cả đoạn"}
                            </span>
                            {att.round === 2 && att.score_summary?.accuracy_score !== undefined && (
                              <span className="badge badge-neutral">
                                Acc {att.score_summary.accuracy_score} • Flu {att.score_summary.fluency_score}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: "0.76rem", color: "var(--color-text-subtle)" }}>
                            {new Date(att.created_at).toLocaleString("vi-VN")}
                          </span>
                        </div>

                        {isSentence && (
                          <div style={{ fontSize: "0.84rem", color: "var(--color-text-muted)", marginBottom: 6 }}>
                            <strong>Câu gốc:</strong> {att.target_sentence}
                          </div>
                        )}

                        <div className="ws-history-box">
                          <strong>Bản bạn đã dịch:</strong> {att.user_translation}
                        </div>

                        {att.native_polish && (
                          <div className="ws-history-box ws-history-box--amber">
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                              <strong>✨ Bản AI sửa:</strong>
                              {ttsAvailable && (
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  style={{ padding: "2px 7px", fontSize: "0.72rem" }}
                                  onClick={() => speakText(att.native_polish || "", { lang: ttsLang, rate: ttsRate })}
                                >
                                  <Volume2 size={12} aria-hidden="true" /> Nghe
                                </button>
                              )}
                            </div>
                            <SolutionVocabText
                              text={att.native_polish}
                              lessonId={lesson.id}
                              savedCards={savedFlashcards}
                              vocabHints={lesson.vocab_hints}
                              onSaveCard={handleSaveSolutionFlashcard}
                              compact
                            />
                          </div>
                        )}

                        {att.reference_translation && (
                          <div className="ws-history-box ws-history-box--dashed">
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                              <strong>📖 Bản dịch mẫu:</strong>
                              {ttsAvailable && !att.reference_translation.startsWith("[Chế độ Offline]") && (
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  style={{ padding: "2px 7px", fontSize: "0.72rem" }}
                                  onClick={() => speakText(att.reference_translation || "", { lang: ttsLang, rate: ttsRate })}
                                >
                                  <Volume2 size={12} aria-hidden="true" /> Nghe
                                </button>
                              )}
                            </div>
                            {att.reference_translation.startsWith("[Chế độ Offline]") ? (
                              att.reference_translation
                            ) : (
                              <SolutionVocabText
                                text={att.reference_translation}
                                lessonId={lesson.id}
                                savedCards={savedFlashcards}
                                vocabHints={lesson.vocab_hints}
                                onSaveCard={handleSaveSolutionFlashcard}
                                compact
                              />
                            )}
                          </div>
                        )}

                        {att.mqm_errors.length > 0 && (
                          <div style={{ fontSize: "0.83rem", color: "var(--color-text-muted)", marginBottom: 8 }}>
                            <strong>Lỗi MQM ({att.mqm_errors.length}):</strong>{" "}
                            {att.mqm_errors.map((e) => e.span_error).join(" • ")}
                          </div>
                        )}

                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                          onClick={() => {
                            if (isSentence) {
                              const idx = sentences.findIndex((s) => s.trim() === att.target_sentence?.trim());
                              if (idx >= 0) {
                                setFocusMode("sentence");
                                setActiveSentenceIdx(idx);
                              }
                            } else {
                              setFocusMode("paragraph");
                            }
                            setDraftText(att.user_translation);
                            setRightPaneTab("editor");
                          }}
                        >
                          Nạp lại vào ô dịch để sửa tiếp
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* 2-Step Stepper */}
              <div className="stepper" style={{ gridTemplateColumns: "1fr 1fr" }} aria-label="Tiến trình làm bài">
                <div className={`step-item ${currentStep === 1 ? "active" : "done"}`}>
                  <span>1. Dịch bài (Draft)</span>
                </div>
                <div className={`step-item ${currentStep === 2 ? "active" : ""}`}>
                  <span>2. AI Chấm, Sửa & Thẻ Anki</span>
                </div>
              </div>

              <div className="form-field">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <label htmlFor="translation-input" className="form-label">
                    {focusMode === "sentence"
                      ? `Đang chấm riêng Câu ${Math.min(activeSentenceIdx + 1, sentences.length)} / ${sentences.length}`
                      : "Bản dịch tiếng Anh của bạn (Lượt 1 chẩn đoán → Lượt 2 AI sửa & mở bản mẫu)"}
                  </label>
                </div>

                {focusMode === "sentence" && sentences[activeSentenceIdx] && (
                  <div className="ws-sentence-prompt">
                    <strong>Câu gốc:</strong> {sentences[activeSentenceIdx]}
                  </div>
                )}

                <PromptComposer
                  id="translation-input"
                  value={draftText}
                  onChange={handleDraftChange}
                  onSubmit={handleRound2Submit}
                  placeholder="Hãy viết bản dịch tiếng Anh của bạn tại đây. Đừng ngại mắc lỗi ở Lượt 1 — AI sẽ chỉ ra vị trí cần cải thiện để bạn tự sửa lại ở Lượt 2..."
                  submitting={submitting}
                  submitLabel={submitting ? "Đang chấm & sửa bài..." : "Nộp bài: AI Chấm, Sửa & Tạo thẻ Anki"}
                  minRows={7}
                  ariaLabel={
                    focusMode === "sentence"
                      ? `Đang chấm riêng Câu ${Math.min(activeSentenceIdx + 1, sentences.length)} / ${sentences.length}`
                      : "Bản dịch tiếng Anh của bạn"
                  }
                  leftActions={
                    ttsAvailable ? (
                      <button
                        type="button"
                        className={`btn ${isSpeakingDraft ? "btn-danger-outline" : "btn-amber"}`}
                        style={{ padding: "5px 11px", fontSize: "0.8rem" }}
                        disabled={!draftText.trim() && !isSpeakingDraft}
                        onClick={handleToggleSpeakDraft}
                      >
                        {isSpeakingDraft ? (
                          <Square size={13} aria-hidden="true" />
                        ) : (
                          <Volume2 size={14} aria-hidden="true" />
                        )}
                        <span>{isSpeakingDraft ? "Dừng đọc" : "Nghe bản dịch"}</span>
                      </button>
                    ) : undefined
                  }
                  rightActions={<span className="ws-shortcut-hint">Ctrl + Enter</span>}
                  footerInfo={
                    <span>
                      {enWordCount} từ tiếng Anh • {draftText.length} ký tự • Tự động lưu nháp
                    </span>
                  }
                />
              </div>

              {/* Feature 1: TTS & Shadowing Bar with SlingSlider */}
              {ttsAvailable && (
                <div className="ws-tts-bar" aria-label="Nghe và luyện nói theo bài dịch">
                  <div className="ws-tts-top">
                    <div className="ws-tts-title">
                      <Volume2 size={16} color="var(--color-primary)" aria-hidden="true" />
                      <span>Nghe & Shadowing:</span>
                    </div>

                    <Chips
                      mode="single"
                      size="sm"
                      ariaLabel="Giọng đọc tiếng Anh"
                      value={ttsLang}
                      onChange={(val) => {
                        if (val === "en-US" || val === "en-GB") setTtsLang(val);
                      }}
                      items={ttsLangChipItems}
                    />
                  </div>

                  <div className="ws-tts-slider-wrap">
                    <SlingSlider
                      min={0.7}
                      max={1.3}
                      step={0.1}
                      value={ttsRate}
                      onChange={setTtsRate}
                      formatValue={(v) => `${v.toFixed(1)}x`}
                      label="Tốc độ đọc"
                      ariaLabel="Tốc độ đọc tiếng Anh"
                      compact
                    />
                  </div>
                </div>
              )}

              {errorMsg && (
                <div role="alert" className="ws-error-banner">
                  <AlertTriangle size={17} aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Evaluation & Anki Cards with Hugging Cat */}
              <AnimatePresence initial={false}>
                {round2Result && (
                  <motion.div
                    key={`round2-${lesson.id}-${focusMode}-${activeSentenceIdx}`}
                    className="evaluation-cat-frame"
                    initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={reduced ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <HuggingFrameCat />
                    <div className="evaluation-cat-box">
                      <div className="ws-round2-stack">
                        {/* Score Summary TaskCard */}
                        <TaskCard
                          title="Kết quả đánh giá & Gợi ý sửa"
                          subtitle={round2Result.score.summary || undefined}
                          icon={<Award size={18} aria-hidden="true" />}
                          kpiValue={round2Result.score.accuracy_score ?? 85}
                          kpiUnit="/ 100 Accuracy"
                          badge={`${round2Result.score.major_count ?? 0} Major • ${round2Result.score.minor_count ?? 0} Minor`}
                          badgeTone={(round2Result.score.major_count ?? 0) > 0 ? "amber" : "green"}
                          progress={{
                            value: avgScore,
                            max: 100,
                            label: "Tổng quan chất lượng bản dịch",
                          }}
                        >
                          {round2Result.fromParagraph && (
                            <div className="ws-sync-note">
                              <Volume2 size={14} aria-hidden="true" />
                              <span>
                                Đồng bộ từ kết quả Cả đoạn — sẵn sàng nghe phát âm & shadowing từng câu
                                {round2Result.alignmentExact === false
                                  ? " (ghép câu tương đối do số câu EN/VI khác nhau)"
                                  : ""}
                              </span>
                            </div>
                          )}

                          <div className="ws-score-grid">
                            <div className="ws-score-tile">
                              <div className="ws-score-label">Accuracy</div>
                              <strong className="ws-score-value">
                                {round2Result.score.accuracy_score ?? 85}/100
                              </strong>
                            </div>
                            <div className="ws-score-tile">
                              <div className="ws-score-label">Fluency</div>
                              <strong className="ws-score-value ws-score-value--amber">
                                {round2Result.score.fluency_score ?? 85}/100
                              </strong>
                            </div>
                            <div className="ws-score-tile">
                              <div className="ws-score-label">Lỗi còn lại</div>
                              <strong className="ws-score-value ws-score-value--err">
                                {round2Result.score.major_count ?? 0} Major • {round2Result.score.minor_count ?? 0} Minor
                              </strong>
                            </div>
                          </div>
                        </TaskCard>

                        {/* AI Polish on User's Own Draft */}
                        {round2Result.native_polish && (
                          <TaskCard
                            title="Bản AI sửa & trau chuốt từ bài viết của bạn"
                            icon={<Sparkles size={17} aria-hidden="true" />}
                            badge="Native Polish"
                            badgeTone="orange"
                            collapsible
                            headerAction={
                              ttsAvailable ? (
                                <div className="ws-tts-actions">
                                  {focusMode === "sentence" && (
                                    <button
                                      type="button"
                                      className="btn btn-amber"
                                      style={{ padding: "3px 8px", fontSize: "0.74rem" }}
                                      title="Nghe chậm 0.8x để shadowing"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleSpeak("polish", round2Result.native_polish, 0.8);
                                      }}
                                    >
                                      <Volume2 size={12} aria-hidden="true" />
                                      <span>0.8x</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className={`btn ${speakingTarget === "polish" ? "btn-danger-outline" : "btn-outline"}`}
                                    style={{ padding: "3px 9px", fontSize: "0.76rem" }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleSpeak("polish", round2Result.native_polish);
                                    }}
                                  >
                                    {speakingTarget === "polish" ? (
                                      <Square size={12} aria-hidden="true" />
                                    ) : (
                                      <Volume2 size={13} aria-hidden="true" />
                                    )}
                                    <span>{speakingTarget === "polish" ? "Dừng" : "Nghe"}</span>
                                  </button>
                                </div>
                              ) : undefined
                            }
                          >
                            <SolutionVocabText
                              text={round2Result.native_polish}
                              lessonId={lesson.id}
                              savedCards={savedFlashcards}
                              vocabHints={lesson.vocab_hints}
                              onSaveCard={handleSaveSolutionFlashcard}
                            />
                          </TaskCard>
                        )}

                        {/* Natural Reference Translation */}
                        {round2Result.reference_translation && (
                          <TaskCard
                            title="Bản dịch mẫu tự nhiên"
                            subtitle="Tham khảo đối chiếu"
                            icon={<BookOpen size={17} aria-hidden="true" />}
                            badge="Reference"
                            badgeTone="amber"
                            collapsible
                            headerAction={
                              ttsAvailable &&
                              !round2Result.reference_translation.startsWith("[Chế độ Offline]") ? (
                                <div className="ws-tts-actions">
                                  {focusMode === "sentence" && (
                                    <button
                                      type="button"
                                      className="btn btn-amber"
                                      style={{ padding: "3px 8px", fontSize: "0.74rem" }}
                                      title="Nghe chậm 0.8x để shadowing"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleSpeak("reference", round2Result.reference_translation, 0.8);
                                      }}
                                    >
                                      <Volume2 size={12} aria-hidden="true" />
                                      <span>0.8x</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className={`btn ${speakingTarget === "reference" ? "btn-danger-outline" : "btn-outline"}`}
                                    style={{ padding: "3px 9px", fontSize: "0.76rem" }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleSpeak("reference", round2Result.reference_translation);
                                    }}
                                  >
                                    {speakingTarget === "reference" ? (
                                      <Square size={12} aria-hidden="true" />
                                    ) : (
                                      <Volume2 size={13} aria-hidden="true" />
                                    )}
                                    <span>{speakingTarget === "reference" ? "Dừng" : "Nghe"}</span>
                                  </button>
                                </div>
                              ) : undefined
                            }
                          >
                            {round2Result.reference_translation.startsWith("[Chế độ Offline]") ? (
                              <div className="ws-result-prose">{round2Result.reference_translation}</div>
                            ) : (
                              <SolutionVocabText
                                text={round2Result.reference_translation}
                                lessonId={lesson.id}
                                savedCards={savedFlashcards}
                                vocabHints={lesson.vocab_hints}
                                onSaveCard={handleSaveSolutionFlashcard}
                              />
                            )}
                          </TaskCard>
                        )}

                        {/* MQM Remaining Errors */}
                        {round2Result.remaining_errors.length > 0 && (
                          <TaskCard
                            title="Điểm bạn có thể tự trau chuốt thêm"
                            icon={<AlertTriangle size={17} aria-hidden="true" />}
                            badge={`${round2Result.remaining_errors.length} gợi ý`}
                            badgeTone="amber"
                            collapsible
                          >
                            <div className="ws-mqm-list">
                              {round2Result.remaining_errors.map((err, i) => (
                                <div key={i} className="ws-mqm-item">
                                  <strong>{err.span_error}</strong> ({err.category} • {err.severity}):{" "}
                                  {err.hint_to_fix}
                                </div>
                              ))}
                            </div>
                          </TaskCard>
                        )}

                        {/* Saved Anki Cards */}
                        {round2Result.saved_cards.length > 0 && (
                          <TaskCard
                            title={`Thẻ Anki L1 → L2 vừa trích xuất (${round2Result.saved_cards.length})`}
                            icon={<Layers size={17} aria-hidden="true" />}
                            badge="FSRS"
                            badgeTone="green"
                          >
                            <div className="ws-anki-actions">
                              <button
                                type="button"
                                className="btn btn-primary"
                                style={{ padding: "6px 12px", fontSize: "0.84rem" }}
                                onClick={() => handleSyncCards(round2Result.saved_cards.map((c) => c.id))}
                              >
                                <UploadCloud size={15} aria-hidden="true" />
                                <span>Đẩy sang Anki (FSRS)</span>
                              </button>
                              <button
                                type="button"
                                className="btn btn-outline"
                                style={{ padding: "6px 12px", fontSize: "0.84rem" }}
                                onClick={onGoToFlashcards}
                              >
                                Mở kho thẻ
                              </button>
                            </div>

                            {syncMessage && (
                              <div
                                style={{
                                  fontSize: "0.86rem",
                                  marginBottom: 8,
                                  color: "var(--color-primary-hover)",
                                  fontWeight: 600,
                                }}
                              >
                                {syncMessage}
                              </div>
                            )}

                            <div className="ws-anki-list">
                              {round2Result.saved_cards.map((card) => (
                                <div key={card.id} className="ws-anki-card">
                                  <div>
                                    <strong>Mặt trước (VI):</strong> {card.front_vi}
                                  </div>
                                  <div className="ws-anki-back">
                                    <strong>Mặt sau (EN):</strong> {card.back_en}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </TaskCard>
                        )}

                        {round2Result.saved_cards.length === 0 && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              color: "var(--color-success)",
                              fontSize: "0.9rem",
                            }}
                          >
                            <CheckCircle2 size={17} aria-hidden="true" />
                            <span>
                              Bài học đã hoàn thành. Xem lại toàn bộ thẻ đã lưu tại tab Ôn Tập & Anki.
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
