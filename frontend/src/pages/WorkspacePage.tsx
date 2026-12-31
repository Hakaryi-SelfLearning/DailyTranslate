import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { api, resolveApiUrl } from "../api/client";
import { AiGradingAnimation } from "../components/AiGradingAnimation";
import { FocusTimer } from "../components/FocusTimer";
import { MicroReflectionCard } from "../components/MicroReflectionCard";
import { RetranslationModal } from "../components/RetranslationModal";
import { SolutionVocabText } from "../components/SolutionVocabText";
import { WordDiffBox } from "../components/WordDiffBox";
import type {
  AdaptiveScaffoldingInfo,
  Flashcard,
  KnownVocabItem,
  Lesson,
  MqmError,
  RetranslationItem,
  ScoreSummary,
  StreakInfo,
} from "../types";
import { handleGlowPointerMove, spawnNeonRipple } from "../utils/interactiveEffects";
import { alignSentenceByIndex } from "../utils/sentenceAlign";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/tts";

type ScaffoldingLevel = "full" | "vocab_only" | "hidden";

interface WorkspacePageProps {
  lessons: Lesson[];
  selectedLessonId: number | null;
  onSelectLesson: (id: number) => void;
  onRefreshLessons: () => Promise<void>;
  onGoToFlashcards: () => void;
  streak: StreakInfo | null;
  onRefreshStreak: () => Promise<void>;
  userId?: string | null;
}

function formatFriendlyErrorCategory(category: string): string {
  const lower = category.toLowerCase();
  if (lower.includes("accuracy")) return "Sai / thiếu nghĩa";
  if (lower.includes("fluency") || lower.includes("style")) return "Cách chọn từ & văn phong";
  return category;
}

function formatFriendlySeverity(severity: string): { label: string; isMajor: boolean } {
  const lower = severity.toLowerCase();
  if (lower === "major") return { label: "Lỗi nặng", isMajor: true };
  if (lower === "minor") return { label: "Lỗi nhẹ", isMajor: false };
  return { label: severity, isMajor: false };
}

export function WorkspacePage({
  lessons,
  selectedLessonId,
  onSelectLesson,
  onRefreshLessons,
  onGoToFlashcards,
  streak: _streak,
  onRefreshStreak,
  userId,
}: WorkspacePageProps) {
  const scopeKey = userId || "guest";
  const reduced = useReducedMotion();
  const lesson = useMemo(
    () => lessons.find((l) => l.id === selectedLessonId) ?? lessons[0] ?? null,
    [lessons, selectedLessonId]
  );

  const [scaffoldingLevel, setScaffoldingLevel] = useState<ScaffoldingLevel>("full");
  const [hintTab, setHintTab] = useState<"vocab" | "grammar">("vocab");
  const [draftText, setDraftText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [gradingElapsedMs, setGradingElapsedMs] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Sentence Focus Mode (default: sentence)
  const [focusMode, setFocusMode] = useState<"paragraph" | "sentence">(() => {
    try {
      return localStorage.getItem("dt_focus_mode") === "paragraph" ? "paragraph" : "sentence";
    } catch {
      return "sentence";
    }
  });
  const [activeSentenceIdx, setActiveSentenceIdx] = useState(0);

  // TTS & Shadowing
  const [ttsLang, setTtsLang] = useState<"en-US" | "en-GB">("en-US");
  const [ttsRate, setTtsRate] = useState<number>(1.0);
  const [speakingTarget, setSpeakingTarget] = useState<"draft" | "polish" | "reference" | null>(null);
  const isSpeakingDraft = speakingTarget === "draft";

  // Quick Save Flashcards
  const [savedHintKeys, setSavedHintKeys] = useState<Record<string, boolean>>({});
  const [savedFlashcards, setSavedFlashcards] = useState<Flashcard[]>([]);
  const [rightPaneTab, setRightPaneTab] = useState<"editor" | "history">("editor");

  // Group 1: Adaptive Scaffolding, Progressive Reveal, Known Vocab
  const [knownVocab, setKnownVocab] = useState<KnownVocabItem[]>([]);
  const [showHiddenKnown, setShowHiddenKnown] = useState(false);
  const [revealedHintKeys, setRevealedHintKeys] = useState<Record<string, boolean>>({});
  const [adaptiveInfo, setAdaptiveInfo] = useState<AdaptiveScaffoldingInfo | null>(null);
  const [fadeBannerDismissed, setFadeBannerDismissed] = useState(false);

  // Group 1: Delayed Re-translation (3 / 7 / 21 days)
  const [dueRetranslations, setDueRetranslations] = useState<RetranslationItem[]>([]);
  const [retranslationModalOpen, setRetranslationModalOpen] = useState(false);

  // Group 1: Optional Round 1 Diagnose (D2R)
  const [diagnosing, setDiagnosing] = useState(false);
  const [round1Result, setRound1Result] = useState<{
    user_translation: string;
    errors: MqmError[];
    encouragement: string;
  } | null>(null);

  // Evaluation Result
  const [round2Result, setRound2Result] = useState<{
    remaining_errors: MqmError[];
    score: ScoreSummary;
    native_polish: string;
    reference_translation: string;
    saved_cards: Flashcard[];
    user_translation?: string;
    attempt_id?: number;
    independence_score?: number;
    enqueued_retranslation?: boolean;
    fromParagraph?: boolean;
    alignmentExact?: boolean;
  } | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const evalPanelRef = useRef<HTMLElement>(null);

  const sentences = useMemo(() => {
    if (!lesson?.raw_text) return [];
    return lesson.raw_text
      .split(/(?<=[.!?…])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [lesson?.raw_text]);

  const lastSavedLessonRef = useRef<number | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!lesson) return;
    setErrorMsg(null);
    setSyncMessage(null);
    setSavedHintKeys({});
    setRevealedHintKeys({});
    setRound1Result(null);
  }, [lesson?.id]);

  const refreshRetranslations = () => {
    api
      .getDueRetranslations(false)
      .then((res) => setDueRetranslations(res.items || []))
      .catch(() => {});
  };

  useEffect(() => {
    api
      .getKnownVocab()
      .then(setKnownVocab)
      .catch(() => {});
    api
      .getAnalytics()
      .then((res) => setAdaptiveInfo(res.adaptive_scaffolding ?? null))
      .catch(() => {});
    refreshRetranslations();
  }, []);

  useEffect(() => {
    if (!lesson || lesson.cover_url) return;
    let active = true;
    api
      .generateLessonCover(lesson.id, false)
      .then((res) => {
        if (active && res.cover_url) {
          onRefreshLessons();
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [lesson?.id, lesson?.cover_url, onRefreshLessons]);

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
        const savedIdx = Number(localStorage.getItem(`dt_sentence_idx_${scopeKey}_${lesson.id}`));
        const maxIdx = Math.max(0, sentences.length - 1);
        const restoredIdx =
          Number.isInteger(savedIdx) && savedIdx >= 0 ? Math.min(savedIdx, maxIdx) : 0;
        lastSavedLessonRef.current = lesson.id;
        setActiveSentenceIdx(restoredIdx);
      } else {
        localStorage.setItem(`dt_sentence_idx_${scopeKey}_${lesson.id}`, String(activeSentenceIdx));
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
        ? `dt_draft_${scopeKey}_${lesson.id}_s_${activeSentenceIdx}`
        : `dt_draft_${scopeKey}_${lesson.id}`;
    const savedLocal = localStorage.getItem(storageKey);
    const latestMatch = matchingAttempts[matchingAttempts.length - 1];
    const r1 = [...matchingAttempts].reverse().find((a) => a.round === 1);
    const r2 = [...matchingAttempts].reverse().find((a) => a.round === 2);

    setRound1Result(
      r1
        ? {
            user_translation: r1.user_translation || "",
            errors: r1.mqm_errors || [],
            encouragement: r1.score_summary?.encouragement || "",
          }
        : null
    );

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
              user_translation: r2.user_translation || "",
              attempt_id: r2.id,
              independence_score: r2.independence_score ?? 100,
              fromParagraph: false,
            }
          : null
      );
      return;
    }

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
      user_translation: alignedUser.sentence,
      attempt_id: paragraphR2.id,
      independence_score: paragraphR2.independence_score ?? 100,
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
          ? `dt_draft_${scopeKey}_${lesson.id}_s_${activeSentenceIdx}`
          : `dt_draft_${scopeKey}_${lesson.id}`;
      localStorage.setItem(key, val);
    }
  };

  const enWordCount = useMemo(() => {
    const trimmed = draftText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [draftText]);

  const currentStep = round2Result ? 2 : 1;

  useEffect(() => {
    if (!submitting) {
      setGradingElapsedMs(0);
      return;
    }
    const startedAt = Date.now();
    setGradingElapsedMs(0);
    const id = window.setInterval(() => {
      setGradingElapsedMs(Date.now() - startedAt);
    }, 200);
    return () => window.clearInterval(id);
  }, [submitting]);

  const gradingSeconds = Math.floor(gradingElapsedMs / 1000);
  const gradingProgress = Math.min(
    95,
    Math.round(8 + 87 * (1 - Math.exp(-gradingElapsedMs / 9000)))
  );
  const gradingStageText =
    gradingSeconds < 3
      ? "Đang gửi bài dịch và đối chiếu với đoạn gốc..."
      : gradingSeconds < 8
        ? "AI đang phân tích lỗi Chính xác & Tự nhiên (MQM)..."
        : gradingSeconds < 16
          ? "Đang tạo bản sửa tự nhiên và trích xuất thẻ từ vựng..."
          : "Đang hoàn tất kết quả chấm bài (tối đa 30 giây)...";

  const knownVocabSet = useMemo(() => {
    const s = new Set<string>();
    for (const kv of knownVocab) {
      if (kv.term_en) s.add(kv.term_en.trim().toLowerCase());
    }
    return s;
  }, [knownVocab]);

  const { visibleVocabHints, hiddenKnownCount } = useMemo(() => {
    if (!lesson) return { visibleVocabHints: [], hiddenKnownCount: 0 };
    const entries = lesson.vocab_hints.map((vh, origIdx) => {
      const enLower = (vh.en_suggestion || "").trim().toLowerCase();
      const parts = enLower
        .split("/")
        .map((p) => p.trim())
        .filter(Boolean);
      const isKnown =
        knownVocabSet.has(enLower) || (parts.length > 0 && parts.every((p) => knownVocabSet.has(p)));
      return { vh, origIdx, isKnown };
    });
    const hiddenCount = entries.filter((e) => e.isKnown).length;
    const filtered = showHiddenKnown ? entries : entries.filter((e) => !e.isKnown);
    return { visibleVocabHints: filtered, hiddenKnownCount: hiddenCount };
  }, [lesson, knownVocabSet, showHiddenKnown]);

  const totalHintsCount = useMemo(() => {
    if (!lesson) return 0;
    return visibleVocabHints.length + lesson.grammar_hints.length;
  }, [lesson, visibleVocabHints.length]);

  const revealedCount = useMemo(() => {
    return Object.values(revealedHintKeys).filter(Boolean).length;
  }, [revealedHintKeys]);

  const predictedIndependence = useMemo(() => {
    if (scaffoldingLevel === "hidden") return 100;
    if (totalHintsCount <= 0) return 100;
    return Math.max(20, Math.round(100 - (Math.min(revealedCount, totalHintsCount) / totalHintsCount) * 70));
  }, [scaffoldingLevel, totalHintsCount, revealedCount]);

  const handleMarkKnown = async (termEn: string, viPhrase: string) => {
    try {
      const added = await api.addKnownVocab(termEn, viPhrase);
      setKnownVocab((prev) =>
        prev.some((x) => x.id === added.id) ? prev : [added, ...prev]
      );
      showToast(`Đã đánh dấu “${termEn}” là đã biết — sẽ tự ẩn ở các bài sau.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể đánh dấu từ đã biết.");
    }
  };

  const handleRevealHint = (key: string) => {
    setRevealedHintKeys((prev) => ({ ...prev, [key]: true }));
  };

  const handleRound1Diagnose = async () => {
    if (!lesson || !draftText.trim()) return;
    setDiagnosing(true);
    setErrorMsg(null);
    const targetSentence = focusMode === "sentence" ? sentences[activeSentenceIdx] : undefined;
    try {
      const res = await api.diagnoseRound1(lesson.id, draftText, targetSentence);
      setRound1Result({
        user_translation: draftText,
        errors: res.errors || [],
        encouragement: res.encouragement || "",
      });
      await onRefreshLessons();
      await onRefreshStreak();
      showToast("Đã chẩn đoán nháp Lượt 1! Hãy tự sửa lỗi rồi nộp Lượt 2.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể chẩn đoán bản nháp lúc này.");
    } finally {
      setDiagnosing(false);
    }
  };

  const handleRound2Submit = async () => {
    if (!lesson || !draftText.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    const targetSentence = focusMode === "sentence" ? sentences[activeSentenceIdx] : undefined;
    try {
      const res = await api.reviseRound2(lesson.id, draftText, targetSentence, {
        revealed_hints_count: revealedCount,
        total_hints_count: totalHintsCount,
        scaffolding_level: scaffoldingLevel,
      });
      setRound2Result({
        remaining_errors: res.remaining_errors,
        score: res.score,
        native_polish: res.native_polish || "",
        reference_translation: res.reference_translation || "",
        saved_cards: res.saved_cards ?? [],
        user_translation: draftText,
        attempt_id: res.attempt_id,
        independence_score: res.independence_score ?? predictedIndependence,
        enqueued_retranslation: Boolean(res.enqueued_retranslation),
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
      api
        .getAnalytics()
        .then((a) => setAdaptiveInfo(a.adaptive_scaffolding ?? null))
        .catch(() => {});
      refreshRetranslations();
      if (res.enqueued_retranslation) {
        showToast("Đã chấm bài! Câu có lỗi nặng đã được hẹn dịch lại sau 3 ngày.");
      } else if (res.used_fallback) {
        showToast(
          "Đã chấm bài xong (tự chuyển sang chế độ nhanh do model chính đang quá tải)."
        );
      } else {
        showToast("Đã chấm điểm và gợi ý sửa lỗi chi tiết cho bài dịch!");
      }
      window.setTimeout(() => {
        evalPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 120);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể chấm bài dịch lúc này.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncCards = async (cardIds: number[]) => {
    setSyncMessage(null);
    try {
      const res = await api.ankiSync(cardIds.length ? cardIds : undefined);
      const msg = res.message || `Đã gửi ${res.synced_count} thẻ vào ứng dụng thẻ nhớ!`;
      setSyncMessage(msg);
      showToast(msg);
    } catch (err) {
      setSyncMessage(err instanceof Error ? err.message : "Chưa thể đồng bộ sang ứng dụng thẻ nhớ.");
    }
  };

  const handleSaveSolutionFlashcard = async (payload: {
    lesson_id: number;
    front_vi: string;
    back_en: string;
    pos?: string;
    note: string;
  }): Promise<Flashcard> => {
    const created = await api.createFlashcard(payload);
    setSavedFlashcards((prev) => {
      if (prev.some((c) => c.id === created.id)) return prev;
      return [created, ...prev];
    });
    showToast(`Đã lưu thẻ: “${payload.back_en}”`);
    return created;
  };

  const handleQuickSaveHint = async (
    key: string,
    frontVi: string,
    backEn: string,
    note: string,
    pos = ""
  ) => {
    if (!lesson || savedHintKeys[key]) return;
    try {
      await handleSaveSolutionFlashcard({
        lesson_id: lesson.id,
        front_vi: frontVi,
        back_en: backEn,
        pos,
        note,
      });
      setSavedHintKeys((prev) => ({ ...prev, [key]: true }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu thẻ nhớ.");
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

  if (!lesson) {
    return (
      <div className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl text-center flex flex-col items-center gap-gutter-sm">
        <span className="material-symbols-outlined text-display-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
          menu_book
        </span>
        <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
          Chưa có bài học nào
        </h2>
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
          Hãy sang mục <strong>Kho Bài Học</strong> để lấy bài từ kênh tin hoặc dán đoạn văn tiếng Việt của bạn.
        </p>
      </div>
    );
  }

  const ttsAvailable = isTtsSupported();
  const activeHintTab = scaffoldingLevel === "full" ? hintTab : "vocab";

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* 0. Delayed Re-translation Banner (3 / 7 / 21 ngày) */}
      {dueRetranslations.length > 0 && (
        <section
          role="region"
          aria-label="Nhắc lịch dịch lại có độ trễ"
          className="rounded-xl bg-light-secondary/10 dark:bg-dark-secondary/15 border border-light-secondary/35 dark:border-dark-secondary/40 px-gutter-md py-3 flex flex-wrap items-center justify-between gap-gutter-sm"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary shrink-0"
              aria-hidden="true"
            >
              history_edu
            </span>
            <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
              Bạn có <strong>{dueRetranslations.length} câu</strong> từng sai lỗi nặng đến hạn{" "}
              <strong>dịch lại không gợi ý</strong> (mốc 3 / 7 / 21 ngày).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRetranslationModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary font-label text-label-sm shadow-sm shrink-0"
          >
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              play_arrow
            </span>
            <span>Thử thách ngay</span>
          </button>
        </section>
      )}

      {/* 1. Lesson Selector, Metadata & Focus Timer Bar */}
      <section
        onPointerMove={handleGlowPointerMove}
        className="hero-aurora-bar glow-surface rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md sm:p-gutter-lg shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md"
      >
        <div className="relative z-10 flex flex-col gap-gutter-sm min-w-0">
          <div className="flex flex-wrap items-center gap-gutter-sm">
            <div className="animate-ornament w-11 h-11 rounded-md bg-light-primary/12 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-light-primary dark:text-dark-primary shrink-0">
              <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                auto_stories
              </span>
            </div>
            <label htmlFor="lesson-select" className="sr-only">
              Chọn bài học
            </label>
            <select
              id="lesson-select"
              value={lesson.id}
              onChange={(e) => onSelectLesson(Number(e.target.value))}
              className="max-w-full sm:max-w-[440px] rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-headline text-title-lg py-2 pl-3 pr-9 focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
            >
              {lessons.map((item) => (
                <option key={item.id} value={item.id}>
                  [{item.word_count} từ] {item.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm font-label text-label-sm">
            <span className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary">
              Chủ đề: {lesson.topic_domain || "Đời sống"}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Văn phong: {lesson.topic_register}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
              Số từ: {lesson.word_count} từ
            </span>
          </div>
        </div>

        <FocusTimer />
      </section>

      {/* Two-Column Translation Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
        {/* LEFT COLUMN (5 cols): Source Reader + Scaffolding */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-lg">
          {/* 2. Vietnamese Source Text Reader */}
          <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-start justify-between gap-gutter-sm">
              <div className="min-w-0">
                <h1 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
                  {lesson.title}
                </h1>
                <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                  Tác giả: <strong>{lesson.author}</strong> · Nguồn:{" "}
                  {lesson.source_url ? (
                    <a
                      href={lesson.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-light-primary dark:text-dark-primary underline decoration-dotted"
                    >
                      {lesson.source_name}
                    </a>
                  ) : (
                    lesson.source_name
                  )}
                </p>
              </div>

              {/* Reading Mode Switch */}
              <div className="inline-flex p-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant shrink-0">
                <button
                  type="button"
                  onClick={() => setFocusMode("sentence")}
                  className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors ${
                    focusMode === "sentence"
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  Từng câu
                </button>
                <button
                  type="button"
                  onClick={() => setFocusMode("paragraph")}
                  className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors ${
                    focusMode === "paragraph"
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  Cả đoạn
                </button>
              </div>
            </header>

            {lesson.cover_url && (
              <div className="relative w-full h-[190px] sm:h-[210px] rounded-xl overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low shadow-sm">
                <img
                  src={resolveApiUrl(lesson.cover_url) ?? undefined}
                  alt={`Minh họa bài đọc ${lesson.title}`}
                  className="w-full h-full object-cover"
                />
                <div
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/30 to-transparent"
                  aria-hidden="true"
                />
                {lesson.part_number != null && (
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 text-white border border-white/25 backdrop-blur-sm font-label text-[11px] font-semibold">
                    Phần {lesson.part_number}
                  </span>
                )}
              </div>
            )}

            {focusMode === "paragraph" ? (
              <div className="p-gutter-md rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
                <p className="font-body text-body-lg text-light-on-surface dark:text-dark-on-surface leading-relaxed whitespace-pre-wrap">
                  {lesson.raw_text}
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-gutter-sm">
                <div className="flex flex-col gap-gutter-xs max-h-[380px] overflow-y-auto pr-1">
                  {sentences.map((sent, idx) => {
                    const sentAttempts = lesson.attempts.filter(
                      (a) => (a.target_sentence ?? "").trim() === sent.trim()
                    );
                    const latestRound2 = [...sentAttempts].reverse().find((a) => a.round === 2);
                    const latestAny = sentAttempts[sentAttempts.length - 1];
                    const isDone = Boolean(latestAny);
                    const isActive = idx === activeSentenceIdx;
                    const savedDisplay =
                      latestRound2?.native_polish || latestAny?.user_translation || "";

                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActiveSentenceIdx(idx)}
                        className={`w-full text-left rounded-lg p-3 border flex flex-col gap-1 transition-all ${
                          isActive
                            ? "bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary shadow-sm"
                            : isDone
                              ? "bg-light-primary/5 dark:bg-dark-primary/10 border-light-primary/35 dark:border-dark-primary/35"
                              : "bg-light-surface-container-low/50 dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 font-label text-label-sm">
                          <span className="tabular-nums text-light-on-surface dark:text-dark-on-surface font-semibold">
                            Câu {idx + 1}
                          </span>
                          <span
                            className={
                              isDone
                                ? "text-light-primary dark:text-dark-primary"
                                : isActive
                                  ? "text-light-secondary dark:text-dark-secondary"
                                  : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                            }
                          >
                            {latestRound2 ? "✓ Đã xong" : isDone ? "✓ Lượt 1" : isActive ? "Đang dịch" : "Chưa dịch"}
                          </span>
                        </div>
                        <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                          {sent}
                        </p>
                        {savedDisplay && (
                          <p className="font-body text-body-md text-light-primary dark:text-dark-primary italic truncate">
                            ↳ {savedDisplay}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>

                <footer className="flex items-center justify-between pt-gutter-sm border-t border-light-outline-variant dark:border-dark-outline-variant">
                  <button
                    type="button"
                    disabled={activeSentenceIdx <= 0}
                    onClick={() => setActiveSentenceIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface font-label text-label-sm disabled:opacity-45"
                  >
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      arrow_back
                    </span>
                    <span>Câu trước</span>
                  </button>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    Câu {Math.min(activeSentenceIdx + 1, sentences.length)} / {sentences.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeSentenceIdx >= sentences.length - 1}
                    onClick={() => setActiveSentenceIdx((i) => Math.min(sentences.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface font-label text-label-sm disabled:opacity-45"
                  >
                    <span>Câu tiếp</span>
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                </footer>
              </div>
            )}
          </section>

          {/* 3. Scaffolding (Giàn giáo gợi ý) */}
          <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  lightbulb
                </span>
                <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Giàn giáo gợi ý
                </h2>
                <span
                  title="Điểm tự lực giảm dần mỗi khi bạn hé lộ một gợi ý tiếng Anh"
                  className="px-2 py-0.5 rounded-full bg-light-primary/12 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm tabular-nums"
                >
                  Tự lực: {predictedIndependence}%
                </span>
              </div>

              <div className="inline-flex p-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
                {(
                  [
                    { id: "full", label: "Đầy đủ" },
                    { id: "vocab_only", label: "Chỉ từ vựng" },
                    { id: "hidden", label: "Ẩn (Thử thách)" },
                  ] as const
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => {
                      setScaffoldingLevel(lvl.id);
                      if (lvl.id === "vocab_only" && hintTab === "grammar") {
                        setHintTab("vocab");
                      }
                    }}
                    className={`px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors ${
                      scaffoldingLevel === lvl.id
                        ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </header>

            {adaptiveInfo?.should_suggest_fade &&
              scaffoldingLevel === "full" &&
              !fadeBannerDismissed && (
                <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-body text-label-sm text-light-on-surface dark:text-dark-on-surface">
                    🌟 <strong>5 bài gần đây bạn đạt TB {adaptiveInfo.recent_avg_score}/100!</strong>{" "}
                    Thử giảm giàn giáo xuống{" "}
                    <strong>
                      {adaptiveInfo.suggested_level === "hidden"
                        ? "Ẩn (Thử thách)"
                        : "Chỉ từ vựng"}
                    </strong>{" "}
                    để tăng phản xạ nhé.
                  </p>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const nextLvl = adaptiveInfo.suggested_level ?? "vocab_only";
                        setScaffoldingLevel(nextLvl);
                        if (nextLvl === "vocab_only") setHintTab("vocab");
                      }}
                      className="px-2.5 py-1 rounded-md bg-emerald-600 text-white font-label text-label-sm"
                    >
                      Chuyển ngay
                    </button>
                    <button
                      type="button"
                      onClick={() => setFadeBannerDismissed(true)}
                      aria-label="Bỏ qua gợi ý giảm giàn giáo"
                      className="px-1.5 py-1 rounded-md text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm"
                    >
                      Để sau
                    </button>
                  </div>
                </div>
              )}

            <AnimatePresence mode="wait" initial={false}>
              {scaffoldingLevel === "hidden" ? (
                <motion.div
                  key="challenge"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={reduced ? { duration: 0 } : { duration: 0.2 }}
                  className="p-gutter-md rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-center flex flex-col items-center gap-1"
                >
                  <span
                    className="material-symbols-outlined text-headline-sm text-light-secondary dark:text-dark-secondary"
                    aria-hidden="true"
                  >
                    visibility_off
                  </span>
                  <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                    Chế độ Thử thách đang bật
                  </p>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Tự dịch hoàn toàn không gợi ý để kiểm tra phản xạ từ vựng của bạn.
                  </p>
                </motion.div>
              ) : (
                <motion.div
                  key="visible"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                  transition={reduced ? { duration: 0 } : { duration: 0.2 }}
                  className="flex flex-col gap-gutter-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant dark:border-dark-outline-variant pb-2">
                    <div className="flex items-center gap-gutter-sm">
                      <button
                        type="button"
                        onClick={() => setHintTab("vocab")}
                        className={`px-3 py-1.5 rounded-md font-label text-label-sm transition-colors ${
                          activeHintTab === "vocab"
                            ? "bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                            : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        }`}
                      >
                        Từ vựng ({visibleVocabHints.length})
                      </button>
                      {scaffoldingLevel === "full" && (
                        <button
                          type="button"
                          onClick={() => setHintTab("grammar")}
                          className={`px-3 py-1.5 rounded-md font-label text-label-sm transition-colors ${
                            activeHintTab === "grammar"
                              ? "bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                              : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          }`}
                        >
                          Ngữ pháp ({lesson.grammar_hints.length})
                        </button>
                      )}
                    </div>
                    {hiddenKnownCount > 0 && activeHintTab === "vocab" && (
                      <button
                        type="button"
                        onClick={() => setShowHiddenKnown((v) => !v)}
                        className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary underline decoration-dotted"
                      >
                        {showHiddenKnown
                          ? "Ẩn lại từ đã biết"
                          : `Đã ẩn ${hiddenKnownCount} từ đã biết`}
                      </button>
                    )}
                  </div>

                  {activeHintTab === "vocab" && (
                    <div className="flex flex-col gap-gutter-sm">
                      {visibleVocabHints.length === 0 ? (
                        <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant italic py-2">
                          Bạn đã đánh dấu biết hết các từ gợi ý của bài này!
                        </p>
                      ) : (
                        visibleVocabHints.map(({ vh, origIdx: i }) => {
                          const saveKey = `vocab-${lesson.id}-${i}`;
                          const revealKey = `rev-vocab-${lesson.id}-${i}`;
                          const isRevealed = Boolean(revealedHintKeys[revealKey]);
                          const isSavedInBank = savedFlashcards.some((c) => {
                            const cardKey = c.back_en.trim().toLowerCase();
                            return vh.en_suggestion
                              .split("/")
                              .some((part) => part.trim().toLowerCase() === cardKey);
                          });
                          const isSaved = Boolean(savedHintKeys[saveKey]) || isSavedInBank;

                          return (
                            <article
                              key={i}
                              className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                                    {vh.vi_phrase}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant font-label text-label-sm">
                                    {vh.pos}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-tertiary dark:text-dark-tertiary font-label text-label-sm">
                                    Mức {vh.cefr_sense}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    title="Đánh dấu đã biết (ẩn ở bài này & lọc ở bài mới)"
                                    onClick={() => handleMarkKnown(vh.en_suggestion, vh.vi_phrase)}
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-emerald-600 hover:border-emerald-500/50 font-label text-label-sm transition-colors"
                                  >
                                    <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                                      check_circle
                                    </span>
                                    <span>Đã biết</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSaved}
                                    onClick={() =>
                                      handleQuickSaveHint(
                                        saveKey,
                                        vh.vi_phrase,
                                        vh.en_suggestion,
                                        vh.collocation_note,
                                        vh.pos
                                      )
                                    }
                                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-label text-label-sm shrink-0 transition-colors ${
                                      isSaved
                                        ? "bg-light-primary/15 dark:bg-dark-primary/15 border-light-primary/40 dark:border-dark-primary/40 text-light-primary dark:text-dark-primary"
                                        : "bg-light-surface-container-lowest dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary hover:border-light-primary dark:hover:border-dark-primary"
                                    }`}
                                  >
                                    <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                                      {isSaved ? "bookmark_added" : "bookmark_add"}
                                    </span>
                                    <span>{isSaved ? "Đã lưu" : "Lưu thẻ"}</span>
                                  </button>
                                </div>
                              </div>

                              {!isRevealed ? (
                                <button
                                  type="button"
                                  onClick={() => handleRevealHint(revealKey)}
                                  className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-md border border-dashed border-light-primary/45 dark:border-dark-primary/45 bg-light-surface-container-lowest/70 dark:bg-dark-surface-container/60 text-light-primary dark:text-dark-primary font-label text-label-sm hover:bg-light-primary/10 transition-colors"
                                >
                                  <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                    visibility
                                  </span>
                                  <span>Hé lộ gợi ý tiếng Anh</span>
                                </button>
                              ) : (
                                <>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary">
                                      {vh.en_suggestion}
                                    </span>
                                    {ttsAvailable && (
                                      <button
                                        type="button"
                                        aria-label={`Nghe phát âm ${vh.en_suggestion}`}
                                        onClick={() =>
                                          speakText(vh.en_suggestion.split("/")[0], {
                                            lang: ttsLang,
                                            rate: ttsRate,
                                          })
                                        }
                                        className="w-7 h-7 rounded-full flex items-center justify-center bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-primary dark:text-dark-primary hover:scale-105 transition-transform"
                                      >
                                        <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                          volume_up
                                        </span>
                                      </button>
                                    )}
                                  </div>

                                  {vh.collocation_note && (
                                    <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                      <strong>Cách ghép từ tự nhiên:</strong> {vh.collocation_note}
                                    </p>
                                  )}

                                  {vh.example_en && (
                                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                                      <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface italic">
                                        “{vh.example_en}”
                                      </p>
                                      {ttsAvailable && (
                                        <button
                                          type="button"
                                          aria-label="Nghe câu ví dụ"
                                          onClick={() =>
                                            speakText(vh.example_en, { lang: ttsLang, rate: ttsRate })
                                          }
                                          className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 text-light-primary dark:text-dark-primary hover:bg-light-surface-container-lowest dark:hover:bg-dark-surface-container"
                                        >
                                          <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                            volume_up
                                          </span>
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </>
                              )}
                            </article>
                          );
                        })
                      )}
                    </div>
                  )}

                  {activeHintTab === "grammar" && scaffoldingLevel === "full" && (
                    <div className="flex flex-col gap-gutter-sm">
                      {lesson.grammar_hints.map((gh, i) => {
                        const saveKey = `gram-${lesson.id}-${i}`;
                        const revealKey = `rev-gram-${lesson.id}-${i}`;
                        const isRevealed = Boolean(revealedHintKeys[revealKey]);
                        const isSaved = Boolean(savedHintKeys[saveKey]);
                        return (
                          <article
                            key={i}
                            className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                                {gh.grammar_point}
                              </h3>
                              <button
                                type="button"
                                disabled={isSaved}
                                onClick={() =>
                                  handleQuickSaveHint(
                                    saveKey,
                                    gh.vi_trigger_sentence,
                                    gh.structure_frame,
                                    `${gh.grammar_point}: ${gh.usage_tip}`
                                  )
                                }
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border font-label text-label-sm shrink-0 ${
                                  isSaved
                                    ? "bg-light-primary/15 dark:bg-dark-primary/15 border-light-primary/40 dark:border-dark-primary/40 text-light-primary dark:text-dark-primary"
                                    : "bg-light-surface-container-lowest dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary"
                                }`}
                              >
                                <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                                  {isSaved ? "bookmark_added" : "bookmark_add"}
                                </span>
                                <span>{isSaved ? "Đã lưu" : "Lưu thẻ"}</span>
                              </button>
                            </div>
                            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              <strong>Câu kích hoạt:</strong> “{gh.vi_trigger_sentence}”
                            </p>
                            {!isRevealed ? (
                              <button
                                type="button"
                                onClick={() => handleRevealHint(revealKey)}
                                className="inline-flex items-center justify-center gap-1.5 w-full py-2 rounded-md border border-dashed border-light-primary/45 dark:border-dark-primary/45 bg-light-surface-container-lowest/70 dark:bg-dark-surface-container/60 text-light-primary dark:text-dark-primary font-label text-label-sm hover:bg-light-primary/10 transition-colors"
                              >
                                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                  visibility
                                </span>
                                <span>Hé lộ khung câu</span>
                              </button>
                            ) : (
                              <>
                                <p className="font-mono text-mono-md text-light-primary dark:text-dark-primary bg-light-surface-container-lowest dark:bg-dark-surface-container p-2 rounded-sm">
                                  {gh.structure_frame}
                                </p>
                                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                                  <strong>Mẹo:</strong> {gh.usage_tip}
                                </p>
                              </>
                            )}
                          </article>
                        );
                      })}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* RIGHT COLUMN (7 cols): Editor, Steps, History & Evaluation */}
        <div className="lg:col-span-7 flex flex-col gap-gutter-lg lg:sticky lg:top-20">
          {/* 4. Translation Workspace & History Switch */}
          <section
            onPointerMove={handleGlowPointerMove}
            className="glow-surface neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
          >
            {/* 2-Step Progress + Làm bài / Lịch sử Toggle */}
            <header className="relative z-10 flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
              <div className="flex flex-wrap items-center gap-2 font-label text-label-sm">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                    currentStep === 1
                      ? "bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border-light-primary/35 dark:border-dark-primary/45"
                      : "bg-light-primary/15 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border-light-primary/35 dark:border-dark-primary/45"
                  }`}
                >
                  <span className="tabular-nums">1.</span> Dịch bài (Bản nháp)
                </span>
                <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">→</span>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                    currentStep === 2
                      ? "bg-light-primary/15 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border-light-primary/40 dark:border-dark-primary/45"
                      : "bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant border-light-outline-variant dark:border-dark-outline-variant"
                  }`}
                >
                  <span className="tabular-nums">2.</span> Chấm điểm, Sửa bài &amp; Lưu thẻ
                </span>
              </div>

              <div className="inline-flex p-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
                <button
                  type="button"
                  onClick={() => setRightPaneTab("editor")}
                  className={`px-3 py-1 rounded-sm font-label text-label-sm transition-colors ${
                    rightPaneTab === "editor"
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  Làm bài
                </button>
                <button
                  type="button"
                  onClick={() => setRightPaneTab("history")}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-sm font-label text-label-sm transition-colors ${
                    rightPaneTab === "history"
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                      : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                    history
                  </span>
                  <span>Lịch sử đã sửa ({lesson.attempts.length})</span>
                </button>
              </div>
            </header>

            {rightPaneTab === "history" ? (
              <div className="relative z-10 flex flex-col gap-gutter-md">
                {lesson.attempts.length === 0 ? (
                  <div className="p-gutter-lg text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    Bài này chưa có lịch sử chấm nào. Hãy viết bản dịch và bấm Nộp bài để chấm điểm!
                  </div>
                ) : (
                  [...lesson.attempts].reverse().map((att) => {
                    const isSentence = Boolean(att.target_sentence?.trim());
                    return (
                      <article
                        key={att.id}
                        className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
                      >
                        <header className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                                att.round === 2
                                  ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                                  : "bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
                              }`}
                            >
                              {att.round === 2 ? "Lượt 2 • Hoàn thành" : "Lượt 1 • Kiểm tra"}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-tertiary dark:text-dark-tertiary font-label text-label-sm">
                              {isSentence ? "Từng câu" : "Cả đoạn"}
                            </span>
                            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                              {new Date(att.created_at).toLocaleString("vi-VN")}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 font-label text-label-sm tabular-nums">
                            {att.round === 2 && att.score_summary?.accuracy_score !== undefined && (
                              <>
                                <span className="text-light-primary dark:text-dark-primary">
                                  Chính xác: {att.score_summary.accuracy_score}/100
                                </span>
                                <span className="text-light-tertiary dark:text-dark-tertiary">
                                  Tự nhiên: {att.score_summary.fluency_score}/100
                                </span>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                if (isSentence) {
                                  const idx = sentences.findIndex(
                                    (s) => s.trim() === att.target_sentence?.trim()
                                  );
                                  if (idx >= 0) {
                                    setFocusMode("sentence");
                                    setActiveSentenceIdx(idx);
                                  }
                                } else {
                                  setFocusMode("paragraph");
                                }
                                setDraftText(att.user_translation);
                                setRightPaneTab("editor");
                                showToast("Đã nạp lại bản dịch vào ô làm bài");
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
                            >
                              <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                                upload
                              </span>
                              <span>Nạp lại vào ô dịch</span>
                            </button>
                          </div>
                        </header>

                        {isSentence && (
                          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            <strong>Câu gốc:</strong> {att.target_sentence}
                          </p>
                        )}

                        <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                          <strong>Bản dịch:</strong> “{att.user_translation}”
                        </p>

                        {att.native_polish && (
                          <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container p-2.5 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <strong className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                                Bản đã sửa:
                              </strong>
                              {ttsAvailable && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    speakText(att.native_polish || "", { lang: ttsLang, rate: ttsRate })
                                  }
                                  className="px-2 py-0.5 rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                                >
                                  Nghe
                                </button>
                              )}
                            </div>
                            <SolutionVocabText
                              text={att.native_polish}
                              lessonId={lesson.id}
                              savedCards={savedFlashcards}
                              vocabHints={lesson.vocab_hints}
                              viContext={att.target_sentence || lesson.raw_text}
                              onSaveCard={handleSaveSolutionFlashcard}
                              compact
                            />
                          </div>
                        )}

                        {att.reference_translation && (
                          <div className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container p-2.5 border border-dashed border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <strong className="font-label text-label-sm text-light-secondary dark:text-dark-secondary">
                                Bản mẫu:
                              </strong>
                              {ttsAvailable && !att.reference_translation.startsWith("[Chế độ Offline]") && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    speakText(att.reference_translation || "", {
                                      lang: ttsLang,
                                      rate: ttsRate,
                                    })
                                  }
                                  className="px-2 py-0.5 rounded-sm bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                                >
                                  Nghe
                                </button>
                              )}
                            </div>
                            {att.reference_translation.startsWith("[Chế độ Offline]") ? (
                              <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                {att.reference_translation}
                              </span>
                            ) : (
                              <SolutionVocabText
                                text={att.reference_translation}
                                lessonId={lesson.id}
                                savedCards={savedFlashcards}
                                vocabHints={lesson.vocab_hints}
                                viContext={att.target_sentence || lesson.raw_text}
                                onSaveCard={handleSaveSolutionFlashcard}
                                compact
                              />
                            )}
                          </div>
                        )}

                        {att.mqm_errors.length > 0 && (
                          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            <strong>Góp ý sửa ({att.mqm_errors.length}):</strong>{" "}
                            {att.mqm_errors.map((e) => e.span_error).join(" • ")}
                          </p>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            ) : (
              <div className="relative z-10 flex flex-col gap-gutter-md">
                {/* Audio Controls Bar */}
                {ttsAvailable && (
                  <div className="flex flex-wrap items-center justify-between gap-gutter-sm px-3 py-2 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Giọng đọc &amp; Đọc nhại theo:
                      </span>
                      <div className="inline-flex rounded-sm overflow-hidden border border-light-outline-variant dark:border-dark-outline-variant">
                        <button
                          type="button"
                          onClick={() => setTtsLang("en-US")}
                          className={`px-2.5 py-1 font-label text-label-sm transition-colors ${
                            ttsLang === "en-US"
                              ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                              : "bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          }`}
                        >
                          Giọng Anh - Mỹ
                        </button>
                        <button
                          type="button"
                          onClick={() => setTtsLang("en-GB")}
                          className={`px-2.5 py-1 font-label text-label-sm transition-colors ${
                            ttsLang === "en-GB"
                              ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                              : "bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant"
                          }`}
                        >
                          Giọng Anh - Anh
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label
                        htmlFor="speed-range"
                        className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                      >
                        Tốc độ:
                      </label>
                      <input
                        id="speed-range"
                        type="range"
                        min={0.7}
                        max={1.3}
                        step={0.1}
                        value={ttsRate}
                        onChange={(e) => setTtsRate(parseFloat(e.target.value))}
                        className="w-24 accent-light-primary dark:accent-dark-primary"
                      />
                      <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary tabular-nums w-9">
                        {ttsRate.toFixed(1)}x
                      </span>
                    </div>
                  </div>
                )}

                {focusMode === "sentence" && sentences[activeSentenceIdx] && (
                  <div className="p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-primary/30 dark:border-dark-primary/35 font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    <strong className="text-light-primary dark:text-dark-primary">Câu gốc đang dịch:</strong>{" "}
                    {sentences[activeSentenceIdx]}
                  </div>
                )}

                {/* English Translation Textarea */}
                <div className="flex flex-col gap-gutter-xs">
                  <label
                    htmlFor="translation-input"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    {focusMode === "sentence"
                      ? `Bản dịch tiếng Anh của bạn (Câu ${Math.min(activeSentenceIdx + 1, sentences.length)} / ${sentences.length}):`
                      : "Bản dịch tiếng Anh của bạn (Cả đoạn văn):"}
                  </label>
                  <textarea
                    id="translation-input"
                    rows={5}
                    value={draftText}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                        e.preventDefault();
                        handleRound2Submit();
                      }
                    }}
                    placeholder="Nhập bản dịch tiếng Anh tự nhiên của bạn tại đây (bấm Ctrl + Enter để nộp nhanh)..."
                    className="w-full rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md font-body text-body-lg text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                </div>

                {/* Editor Footer */}
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                  <div className="flex flex-wrap items-center gap-gutter-md font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                    <span>
                      {enWordCount} từ · {draftText.length} ký tự
                    </span>
                    <span className="inline-flex items-center gap-1 text-light-primary dark:text-dark-primary">
                      <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                        check_circle
                      </span>
                      Đã lưu nháp tự động
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-gutter-sm w-full sm:w-auto">
                    {ttsAvailable && (
                      <button
                        type="button"
                        disabled={!draftText.trim() && !isSpeakingDraft}
                        onClick={(e) => {
                          spawnNeonRipple(e);
                          handleToggleSpeak("draft", draftText);
                        }}
                        className="ripple-host inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 disabled:opacity-50 w-full sm:w-auto"
                      >
                        <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                          {isSpeakingDraft ? "stop" : "volume_up"}
                        </span>
                        <span>{isSpeakingDraft ? "Dừng đọc" : "Nghe bản dịch"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={diagnosing || submitting || !draftText.trim()}
                      onClick={handleRound1Diagnose}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm disabled:opacity-50 w-full sm:w-auto"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        {diagnosing ? "hourglass_top" : "troubleshoot"}
                      </span>
                      <span>{diagnosing ? "Đang chẩn đoán..." : "Chẩn đoán nháp (Lượt 1)"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={submitting || !draftText.trim()}
                      onClick={(e) => {
                        spawnNeonRipple(e);
                        handleRound2Submit();
                      }}
                      className="ripple-host btn-neon-primary inline-flex items-center justify-center gap-1.5 px-gutter-lg py-2.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-md transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 disabled:opacity-55 w-full sm:w-auto"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        {submitting ? "hourglass_top" : "send"}
                      </span>
                      <span>{submitting ? "Đang chấm & sửa bài..." : "Nộp bài để chấm điểm"}</span>
                    </button>
                  </div>
                </div>

                {submitting && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-xl border border-light-primary/30 dark:border-dark-primary/40 bg-light-surface-container-low dark:bg-dark-surface-container-high p-3.5 sm:p-4 flex flex-col sm:flex-row items-center gap-4"
                  >
                    <AiGradingAnimation reduced={Boolean(reduced)} />

                    <div className="flex-1 w-full flex flex-col gap-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 font-label text-label-sm">
                        <span className="inline-flex items-center gap-2 text-light-on-surface dark:text-dark-on-surface font-medium">
                          <span
                            className={`material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary${reduced ? "" : " animate-spin"}`}
                            aria-hidden="true"
                          >
                            progress_activity
                          </span>
                          <span>{gradingStageText}</span>
                        </span>
                        <span className="tabular-nums text-light-primary dark:text-dark-primary font-semibold">
                          {gradingSeconds}s / 30s · {gradingProgress}%
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Tiến độ chấm bài dịch"
                        aria-valuenow={gradingProgress}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="w-full h-2.5 rounded-full bg-light-surface-container-highest dark:bg-dark-surface-container overflow-hidden"
                      >
                        <div
                          className={`h-full rounded-full bg-light-primary dark:bg-dark-primary${reduced ? "" : " transition-[width] duration-300 ease-out"}`}
                          style={{ width: `${gradingProgress}%` }}
                        />
                      </div>
                      <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        AI đang đọc kỹ bản dịch, đối chiếu ngữ nghĩa và chuẩn bị gợi ý sửa lỗi chi tiết…
                      </p>
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div
                    role="alert"
                    className="rounded-lg bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container px-4 py-2.5 font-label text-label-sm flex items-center gap-2"
                  >
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      error
                    </span>
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Round 1 Diagnose Hints (no direct answer) */}
                {round1Result && !round2Result && (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-gutter-md flex flex-col gap-2">
                    <div className="flex items-center gap-1.5 font-label text-label-lg text-amber-800 dark:text-amber-200">
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        troubleshoot
                      </span>
                      <span>Gợi ý chẩn đoán Lượt 1 (tự sửa trước khi nộp Lượt 2)</span>
                    </div>
                    {round1Result.encouragement && (
                      <p className="font-body text-label-sm text-light-on-surface dark:text-dark-on-surface">
                        {round1Result.encouragement}
                      </p>
                    )}
                    <div className="flex flex-col gap-1.5">
                      {round1Result.errors.map((err, i) => (
                        <div
                          key={i}
                          className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-2.5 font-body text-label-sm text-light-on-surface dark:text-dark-on-surface"
                        >
                          <strong className="text-amber-700 dark:text-amber-300">
                            “{err.span_error}”
                          </strong>{" "}
                          — {err.hint_to_fix}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 5. Evaluation Results */}
          <AnimatePresence initial={false}>
            {rightPaneTab === "editor" && round2Result && (
              <motion.section
                ref={evalPanelRef}
                key={`round2-${lesson.id}-${focusMode}-${activeSentenceIdx}`}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
                transition={reduced ? { duration: 0 } : { duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="xmas-bright-box rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
              >
                <header className="flex flex-wrap items-center justify-between gap-gutter-sm pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
                  <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-lg bg-light-primary/15 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-light-primary dark:text-dark-primary shrink-0">
                      <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                        workspace_premium
                      </span>
                    </div>
                    <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      Đánh giá &amp; Sửa bài
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 font-label text-label-sm tabular-nums">
                    <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary">
                      Chính xác: {round2Result.score.accuracy_score ?? 85}/100
                    </span>
                    <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-tertiary dark:text-dark-tertiary">
                      Tự nhiên: {round2Result.score.fluency_score ?? 85}/100
                    </span>
                    <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Tự lực: {round2Result.independence_score ?? predictedIndependence}/100
                    </span>
                    <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {round2Result.score.major_count ?? 0} lỗi nặng ·{" "}
                      {round2Result.score.minor_count ?? 0} lỗi nhẹ
                    </span>
                  </div>
                </header>

                {round2Result.fromParagraph && (
                  <p className="font-label text-label-sm text-light-primary dark:text-dark-primary flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      volume_up
                    </span>
                    <span>
                      Đồng bộ từ kết quả Cả đoạn — sẵn sàng nghe phát âm &amp; đọc nhại từng câu
                      {round2Result.alignmentExact === false
                        ? " (ghép câu tương đối do số câu Anh/Việt khác nhau)"
                        : ""}
                    </span>
                  </p>
                )}

                {round2Result.score.summary && (
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    <strong>Nhận xét:</strong> {round2Result.score.summary}
                  </p>
                )}

                {/* Word-level Diff (2 tabs) */}
                {(round2Result.native_polish || round1Result?.user_translation) && (
                  <WordDiffBox
                    round1Text={round1Result?.user_translation}
                    round2Text={round2Result.user_translation || draftText}
                    nativePolishText={round2Result.native_polish || round2Result.reference_translation}
                  />
                )}

                {/* Polished + Model Comparison Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                  {round2Result.native_polish && (
                    <article className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                            Bản sửa &amp; trau chuốt
                          </span>
                          {ttsAvailable && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleSpeak("polish", round2Result.native_polish)}
                                className="px-2 py-0.5 rounded-sm bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-sm"
                              >
                                {speakingTarget === "polish" ? "Dừng" : "Nghe"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleToggleSpeak("polish", round2Result.native_polish, 0.8)
                                }
                                className="px-2 py-0.5 rounded-sm bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-tertiary dark:text-dark-tertiary font-label text-label-sm tabular-nums"
                              >
                                0.8x
                              </button>
                            </div>
                          )}
                        </div>
                        <SolutionVocabText
                          text={round2Result.native_polish}
                          lessonId={lesson.id}
                          savedCards={savedFlashcards}
                          vocabHints={lesson.vocab_hints}
                          viContext={
                            focusMode === "sentence" ? sentences[activeSentenceIdx] : lesson.raw_text
                          }
                          onSaveCard={handleSaveSolutionFlashcard}
                        />
                      </div>
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Bấm vào từ hoặc cụm hay để lưu thẻ nhớ
                      </span>
                    </article>
                  )}

                  {round2Result.reference_translation && (
                    <article className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col justify-between gap-gutter-sm">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-label text-label-sm text-light-secondary dark:text-dark-secondary">
                            Bản dịch mẫu tự nhiên
                          </span>
                          {ttsAvailable &&
                            !round2Result.reference_translation.startsWith("[Chế độ Offline]") && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleSpeak("reference", round2Result.reference_translation)
                                  }
                                  className="px-2 py-0.5 rounded-sm bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-sm"
                                >
                                  {speakingTarget === "reference" ? "Dừng" : "Nghe"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleToggleSpeak(
                                      "reference",
                                      round2Result.reference_translation,
                                      0.8
                                    )
                                  }
                                  className="px-2 py-0.5 rounded-sm bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-tertiary dark:text-dark-tertiary font-label text-label-sm tabular-nums"
                                >
                                  0.8x
                                </button>
                              </div>
                            )}
                        </div>
                        {round2Result.reference_translation.startsWith("[Chế độ Offline]") ? (
                          <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                            {round2Result.reference_translation}
                          </p>
                        ) : (
                          <SolutionVocabText
                            text={round2Result.reference_translation}
                            lessonId={lesson.id}
                            savedCards={savedFlashcards}
                            vocabHints={lesson.vocab_hints}
                            viContext={
                              focusMode === "sentence"
                                ? sentences[activeSentenceIdx]
                                : lesson.raw_text
                            }
                            onSaveCard={handleSaveSolutionFlashcard}
                          />
                        )}
                      </div>
                      <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        Bấm vào từ vựng để lưu vào kho ôn tập
                      </span>
                    </article>
                  )}
                </div>

                {/* Errors List */}
                {round2Result.remaining_errors.length > 0 && (
                  <div className="flex flex-col gap-gutter-xs">
                    <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      Điểm cần cải thiện ({round2Result.remaining_errors.length})
                    </h3>
                    <div className="flex flex-col gap-2">
                      {round2Result.remaining_errors.map((err, i) => {
                        const sev = formatFriendlySeverity(err.severity);
                        return (
                          <div
                            key={i}
                            className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-wrap items-center gap-2"
                          >
                            <span
                              className={`px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-sm ${
                                sev.isMajor
                                  ? "text-light-secondary dark:text-dark-secondary"
                                  : "text-light-tertiary dark:text-dark-tertiary"
                              }`}
                            >
                              {sev.label} · {formatFriendlyErrorCategory(err.category)}
                            </span>
                            <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                              <strong>“{err.span_error}”</strong> → {err.hint_to_fix}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Extracted Flashcards */}
                {round2Result.saved_cards.length > 0 ? (
                  <div className="flex flex-col gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant dark:border-dark-outline-variant">
                    <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
                      <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                        Thẻ từ vựng Việt → Anh vừa trích xuất ({round2Result.saved_cards.length} thẻ)
                      </h3>
                      <div className="flex items-center gap-gutter-sm">
                        <button
                          type="button"
                          onClick={(e) => {
                            spawnNeonRipple(e);
                            handleSyncCards(round2Result.saved_cards.map((c) => c.id));
                          }}
                          className="ripple-host btn-neon-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm shadow-sm"
                        >
                          <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                            style
                          </span>
                          <span>Đẩy sang Anki</span>
                        </button>
                        <button
                          type="button"
                          onClick={onGoToFlashcards}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm"
                        >
                          <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                            folder_open
                          </span>
                          <span>Mở kho thẻ</span>
                        </button>
                      </div>
                    </div>

                    {syncMessage && (
                      <p className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                        {syncMessage}
                      </p>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                      {round2Result.saved_cards.map((card) => (
                        <div
                          key={card.id}
                          className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3 flex flex-col gap-1"
                        >
                          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Mặt trước (Tiếng Việt): {card.front_vi}
                          </span>
                          <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary">
                            Mặt sau (Tiếng Anh): {card.back_en}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="font-label text-label-sm text-light-primary dark:text-dark-primary flex items-center gap-1.5 pt-1 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      check_circle
                    </span>
                    <span>
                      Bài học đã hoàn thành. Xem lại toàn bộ thẻ đã lưu tại mục Ôn Tập &amp; Thẻ Nhớ.
                    </span>
                  </p>
                )}

                {/* Optional 30s Micro-Reflection */}
                <MicroReflectionCard
                  lessonId={lesson.id}
                  attemptId={round2Result.attempt_id ?? null}
                  errors={[
                    ...(round2Result.remaining_errors || []),
                    ...(round1Result?.errors || []),
                  ]}
                  onSaved={showToast}
                />
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Delayed Re-translation Modal */}
      {retranslationModalOpen && (
        <RetranslationModal
          items={dueRetranslations}
          onClose={() => setRetranslationModalOpen(false)}
          onUpdated={async () => {
            refreshRetranslations();
            await onRefreshStreak();
          }}
        />
      )}

      {/* Subtle Toast Feedback */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 px-4 py-2.5 rounded-lg bg-light-inverse-surface dark:bg-dark-inverse-surface text-light-inverse-on-surface dark:text-dark-inverse-on-surface font-label text-label-sm shadow-lg flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
            check_circle
          </span>
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
