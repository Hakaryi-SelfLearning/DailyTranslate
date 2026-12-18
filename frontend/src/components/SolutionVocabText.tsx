import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Languages,
  Loader2,
  Plus,
  Sparkles,
  StickyNote,
  TextSelect,
  Type,
  X,
} from "lucide-react";
import { api } from "../api/client";
import type { Flashcard, VocabHint } from "../types";

interface SolutionVocabTextProps {
  text: string;
  lessonId: number;
  savedCards: Flashcard[];
  vocabHints?: VocabHint[];
  viContext?: string;
  onSaveCard: (payload: {
    lesson_id: number;
    front_vi: string;
    back_en: string;
    pos?: string;
    note: string;
  }) => Promise<Flashcard>;
  compact?: boolean;
}

type Segment =
  | { type: "saved"; text: string; start: number; end: number; card: Flashcard }
  | { type: "word"; text: string; start: number; end: number }
  | { type: "plain"; text: string; start: number; end: number };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeTerm(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function extractSentenceAt(text: string, offset: number | null, term: string): string {
  if (!text.trim()) return "";
  const sentenceRegex = /[^.!?\n…]+(?:[.!?…]+|$)/g;
  const sentences: Array<{ text: string; start: number; end: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = sentenceRegex.exec(text)) !== null) {
    const raw = m[0];
    const trimmed = raw.trim();
    if (trimmed) {
      const leadSpaces = raw.length - raw.trimStart().length;
      sentences.push({
        text: trimmed,
        start: m.index + leadSpaces,
        end: m.index + raw.length,
      });
    }
  }
  if (sentences.length === 0) return text.trim();

  if (offset !== null) {
    const byOffset = sentences.find((s) => offset >= s.start && offset <= s.end);
    if (byOffset) return byOffset.text;
  }

  const lowerTerm = normalizeTerm(term);
  if (lowerTerm) {
    const byTerm = sentences.find((s) => s.text.toLowerCase().includes(lowerTerm));
    if (byTerm) return byTerm.text;
  }

  return sentences[0].text;
}

function splitUnmatchedWords(chunk: string, baseOffset: number): Segment[] {
  const parts: Segment[] = [];
  const wordRegex = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = wordRegex.exec(chunk)) !== null) {
    if (match.index > lastIdx) {
      parts.push({
        type: "plain",
        text: chunk.slice(lastIdx, match.index),
        start: baseOffset + lastIdx,
        end: baseOffset + match.index,
      });
    }
    parts.push({
      type: "word",
      text: match[0],
      start: baseOffset + match.index,
      end: baseOffset + match.index + match[0].length,
    });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < chunk.length) {
    parts.push({
      type: "plain",
      text: chunk.slice(lastIdx),
      start: baseOffset + lastIdx,
      end: baseOffset + chunk.length,
    });
  }
  return parts;
}

function tokenizeWithSavedCards(text: string, savedCards: Flashcard[]): {
  segments: Segment[];
  matchedCount: number;
} {
  if (!text) return { segments: [], matchedCount: 0 };

  const termMap = new Map<string, Flashcard>();
  for (const card of savedCards) {
    const key = normalizeTerm(card.back_en);
    if (key.length >= 2 && !termMap.has(key)) {
      termMap.set(key, card);
    }
  }

  if (termMap.size === 0) {
    return { segments: splitUnmatchedWords(text, 0), matchedCount: 0 };
  }

  const sortedTerms = Array.from(termMap.keys()).sort((a, b) => b.length - a.length);
  const pattern = sortedTerms.map((t) => escapeRegExp(t)).join("|");
  const regex = new RegExp(`(?<![A-Za-z0-9'’])(${pattern})(?![A-Za-z0-9'’])`, "gi");

  const segments: Segment[] = [];
  const matchedIds = new Set<number>();
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push(...splitUnmatchedWords(text.slice(lastIndex, match.index), lastIndex));
    }
    const matchedText = match[0];
    const card = termMap.get(normalizeTerm(matchedText));
    if (card) {
      matchedIds.add(card.id);
      segments.push({
        type: "saved",
        text: matchedText,
        start: match.index,
        end: match.index + matchedText.length,
        card,
      });
    } else {
      segments.push(...splitUnmatchedWords(matchedText, match.index));
    }
    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < text.length) {
    segments.push(...splitUnmatchedWords(text.slice(lastIndex), lastIndex));
  }

  return { segments, matchedCount: matchedIds.size };
}

export function SolutionVocabText({
  text,
  lessonId,
  savedCards,
  vocabHints = [],
  viContext = "",
  onSaveCard,
  compact = false,
}: SolutionVocabTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const meaningInputRef = useRef<HTMLInputElement | null>(null);
  const wordInputRef = useRef<HTMLInputElement | null>(null);
  const justDraggedRef = useRef(false);
  const explainSeqRef = useRef(0);
  const meaningDirtyRef = useRef(false);
  const noteDirtyRef = useRef(false);
  const [aiSuggested, setAiSuggested] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [wordEn, setWordEn] = useState("");
  const [pos, setPos] = useState("");
  const [meaningVi, setMeaningVi] = useState("");
  const [note, setNote] = useState("");
  const [explaining, setExplaining] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [inspectedCard, setInspectedCard] = useState<Flashcard | null>(null);

  // Phrase selection mode (2-click range) or Shift+Click range
  const [phraseMode, setPhraseMode] = useState(false);
  const [rangeAnchor, setRangeAnchor] = useState<{ start: number; end: number } | null>(null);

  const { segments, matchedCount } = useMemo(
    () => tokenizeWithSavedCards(text, savedCards),
    [text, savedCards]
  );

  const savedLookup = useMemo(() => {
    const map = new Map<string, Flashcard>();
    for (const card of savedCards) {
      const key = normalizeTerm(card.back_en);
      if (key && !map.has(key)) {
        map.set(key, card);
      }
    }
    return map;
  }, [savedCards]);

  const duplicateCard = useMemo(() => {
    const key = normalizeTerm(wordEn);
    if (!key) return null;
    return savedLookup.get(key) ?? null;
  }, [wordEn, savedLookup]);

  useEffect(() => {
    setComposerOpen(false);
    setInspectedCard(null);
    setFeedback(null);
    setPhraseMode(false);
    setRangeAnchor(null);
  }, [text, lessonId]);

  const openComposerForTerm = (rawTerm: string, startOffset: number | null = null) => {
    const cleaned = rawTerm.trim().replace(/^[,.;:!?()"'“”]+|[,.;:!?()"'“”]+$/g, "");
    if (!cleaned) return;

    const existing = savedLookup.get(normalizeTerm(cleaned));
    if (existing) {
      setInspectedCard(existing);
      setComposerOpen(false);
      setFeedback(null);
      return;
    }

    const hintMatch = vocabHints.find((vh) =>
      vh.en_suggestion
        .split("/")
        .map((part) => normalizeTerm(part))
        .includes(normalizeTerm(cleaned))
    );

    const exampleSentence = extractSentenceAt(text, startOffset, cleaned);
    const initialNote = hintMatch?.collocation_note
      ? exampleSentence
        ? `${hintMatch.collocation_note} | VD: ${exampleSentence}`
        : hintMatch.collocation_note
      : exampleSentence
      ? `VD: ${exampleSentence}`
      : "";

    meaningDirtyRef.current = false;
    noteDirtyRef.current = false;
    setAiSuggested(false);
    setInspectedCard(null);
    setFeedback(null);
    setWordEn(cleaned);
    setPos(hintMatch?.pos || "");
    setMeaningVi(hintMatch ? hintMatch.vi_phrase : "");
    setNote(initialNote);
    setComposerOpen(true);

    requestAnimationFrame(() => {
      meaningInputRef.current?.focus();
    });

    if (!hintMatch) {
      const seq = ++explainSeqRef.current;
      setExplaining(true);
      api
        .explainVocab({
          lesson_id: lessonId,
          term: cleaned,
          english_sentence: exampleSentence,
          vietnamese_context: viContext,
        })
        .then((res) => {
          if (explainSeqRef.current !== seq) return;
          if (!meaningDirtyRef.current && res.meaning_vi) {
            setMeaningVi(res.meaning_vi);
            setAiSuggested(true);
          }
          if (res.pos) {
            setPos((prev) => prev || res.pos || "");
          }
          if (!noteDirtyRef.current && res.note) {
            setNote(res.note);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (explainSeqRef.current === seq) {
            setExplaining(false);
          }
        });
    } else {
      setExplaining(false);
    }
  };

  const openBlankComposer = () => {
    explainSeqRef.current += 1;
    meaningDirtyRef.current = false;
    noteDirtyRef.current = false;
    setAiSuggested(false);
    setExplaining(false);
    setInspectedCard(null);
    setFeedback(null);
    setRangeAnchor(null);
    setWordEn("");
    setPos("");
    setMeaningVi("");
    setNote("");
    setComposerOpen(true);
    requestAnimationFrame(() => {
      wordInputRef.current?.focus();
    });
  };

  const handleMouseUp = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) {
      justDraggedRef.current = false;
      return;
    }
    const selectedText = selection.toString().trim();
    if (selectedText.length < 2 || selectedText.length > 140) {
      justDraggedRef.current = false;
      return;
    }
    if (
      containerRef.current &&
      selection.anchorNode &&
      selection.focusNode &&
      containerRef.current.contains(selection.anchorNode) &&
      containerRef.current.contains(selection.focusNode)
    ) {
      justDraggedRef.current = true;
      setRangeAnchor(null);
      setPhraseMode(false);
      openComposerForTerm(selectedText);
    }
  };

  const handleSegmentActivate = (
    seg: Extract<Segment, { type: "word" | "saved" }>,
    shiftKey: boolean
  ) => {
    if (justDraggedRef.current) {
      justDraggedRef.current = false;
      return;
    }

    // 2-click phrase range selection (via "Chọn cụm từ" mode or Shift+Click)
    if (phraseMode || (shiftKey && rangeAnchor)) {
      if (!rangeAnchor) {
        setRangeAnchor({ start: seg.start, end: seg.end });
        setComposerOpen(false);
        setInspectedCard(null);
        setFeedback(null);
        return;
      }
      const start = Math.min(rangeAnchor.start, seg.start);
      const end = Math.max(rangeAnchor.end, seg.end);
      const phrase = text.slice(start, end);
      setRangeAnchor(null);
      setPhraseMode(false);
      openComposerForTerm(phrase, start);
      return;
    }

    // Store last clicked word as potential Shift+Click anchor
    setRangeAnchor({ start: seg.start, end: seg.end });

    if (seg.type === "saved") {
      setInspectedCard(seg.card);
      setComposerOpen(false);
      setFeedback(null);
      return;
    }

    openComposerForTerm(seg.text, seg.start);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEn = wordEn.trim();
    const trimmedVi = meaningVi.trim();
    if (!trimmedEn || !trimmedVi || duplicateCard || saving) return;

    setSaving(true);
    setFeedback(null);
    try {
      const saved = await onSaveCard({
        lesson_id: lessonId,
        back_en: trimmedEn,
        front_vi: trimmedVi,
        pos: pos.trim(),
        note: note.trim(),
      });
      setComposerOpen(false);
      setWordEn("");
      setPos("");
      setMeaningVi("");
      setNote("");
      setRangeAnchor(null);
      setFeedback({
        type: "success",
        text: saved.already_exists
          ? `"${saved.back_en}" đã có sẵn trong kho ôn tập.`
          : `Đã thêm "${saved.back_en}" vào kho ôn tập.`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Không thể thêm từ vào kho ôn tập.",
      });
    } finally {
      setSaving(false);
    }
  };

  const fieldInputClass =
    "w-full rounded-[10px] bg-light-surface-container-low/85 dark:bg-dark-surface-dim/85 border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 text-sm text-light-on-surface dark:text-dark-on-surface placeholder:text-light-outline dark:placeholder:text-dark-outline focus:outline-none focus:border-light-primary dark:focus:border-dark-primary focus:ring-1 focus:ring-light-primary dark:focus:ring-dark-primary transition-all duration-200";

  return (
    <div className="flex flex-col gap-2.5">
      <div
        ref={containerRef}
        className={`${
          compact ? "text-sm leading-relaxed" : "text-[15px] leading-[1.72]"
        } whitespace-pre-line select-text text-light-on-surface dark:text-dark-on-surface`}
        onMouseDown={() => {
          justDraggedRef.current = false;
        }}
        onMouseUp={handleMouseUp}
      >
        {segments.map((seg, idx) => {
          const isAnchor =
            (seg.type === "word" || seg.type === "saved") &&
            rangeAnchor !== null &&
            seg.start === rangeAnchor.start &&
            seg.end === rangeAnchor.end &&
            phraseMode;

          if (seg.type === "saved") {
            return (
              <span
                key={`${idx}-${seg.start}`}
                role="button"
                tabIndex={0}
                className={`inline-flex items-baseline gap-1 px-1.5 py-0.5 mx-0.5 rounded-full bg-light-primary/15 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border-b-2 border-light-primary/60 dark:border-dark-primary/70 font-semibold hover:bg-light-primary/25 dark:hover:bg-dark-primary/25 transition-colors cursor-pointer select-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                  isAnchor
                    ? "ring-2 ring-light-tertiary dark:ring-dark-tertiary bg-light-tertiary/15 dark:bg-dark-tertiary/15"
                    : ""
                }`}
                title={`Đã có trong kho ôn tập: ${seg.card.front_vi}`}
                onClick={(e) => handleSegmentActivate(seg, e.shiftKey)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSegmentActivate(seg, e.shiftKey);
                  }
                }}
              >
                <span>{seg.text}</span>
                <Check size={12} className="self-center shrink-0" aria-hidden="true" />
              </span>
            );
          }

          if (seg.type === "word") {
            return (
              <span
                key={`${idx}-${seg.start}`}
                role="button"
                tabIndex={0}
                className={`inline rounded px-0.5 -mx-0.5 cursor-pointer select-text transition-colors hover:bg-light-primary/10 dark:hover:bg-dark-primary/10 hover:underline hover:decoration-dotted hover:underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
                  isAnchor
                    ? "bg-light-tertiary/20 dark:bg-dark-tertiary/20 ring-1 ring-light-tertiary dark:ring-dark-tertiary px-1"
                    : ""
                }`}
                title={
                  phraseMode
                    ? rangeAnchor
                      ? `Nhấp để kết thúc cụm từ tại "${seg.text}"`
                      : `Nhấp để bắt đầu cụm từ từ "${seg.text}"`
                    : `Nhấp để thêm "${seg.text}" (hoặc bôi đen / Shift+nhấp để chọn cụm từ)`
                }
                onClick={(e) => handleSegmentActivate(seg, e.shiftKey)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleSegmentActivate(seg, e.shiftKey);
                  }
                }}
              >
                {seg.text}
              </span>
            );
          }

          return <span key={`${idx}-${seg.start}`}>{seg.text}</span>;
        })}
      </div>

      <div className="pt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-light-outline-variant/60 dark:border-dark-outline-variant/60">
        <span className="text-xs text-light-on-surface-variant dark:text-dark-on-surface-variant">
          {phraseMode
            ? rangeAnchor
              ? "Đang chọn cụm từ: nhấp từ cuối cụm để hoàn tất"
              : "Đang chọn cụm từ: nhấp từ đầu tiên của cụm"
            : "Bôi đen hoặc bật Chọn cụm từ để lưu cả cụm; nhấp 1 từ để lưu nhanh"}
        </span>
        <div className="inline-flex flex-wrap items-center gap-2">
          {matchedCount > 0 && (
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-primary/12 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/30 text-light-primary dark:text-dark-primary font-label text-xs font-semibold"
              title="Số từ/cụm từ trong bài giải đã có sẵn trong kho ôn tập"
            >
              <BookmarkCheck size={13} aria-hidden="true" />
              <span>{matchedCount} từ đã lưu</span>
            </span>
          )}
          <button
            type="button"
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border font-label text-xs font-semibold transition-all active:scale-95 ${
              phraseMode
                ? "bg-light-tertiary/15 dark:bg-dark-tertiary/15 border-light-tertiary/60 dark:border-dark-tertiary/60 text-light-tertiary dark:text-dark-tertiary"
                : "bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:border-light-primary/50 dark:hover:border-dark-primary/50"
            }`}
            aria-pressed={phraseMode}
            onClick={() => {
              setPhraseMode((prev) => {
                const next = !prev;
                setRangeAnchor(null);
                return next;
              });
            }}
          >
            <TextSelect size={13} aria-hidden="true" />
            <span>{phraseMode ? "Đang chọn cụm..." : "Chọn cụm từ"}</span>
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-primary/12 dark:bg-dark-primary/15 border border-light-primary/35 dark:border-dark-primary/35 text-light-primary dark:text-dark-primary hover:bg-light-primary/20 dark:hover:bg-dark-primary/25 font-label text-xs font-semibold transition-all active:scale-95"
            onClick={openBlankComposer}
          >
            <Plus size={13} aria-hidden="true" />
            <span>Thêm từ vựng</span>
          </button>
        </div>
      </div>

      {inspectedCard && (
        <div
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-light-primary/10 dark:bg-dark-primary/12 border border-light-primary/30 dark:border-dark-primary/30 text-light-primary dark:text-dark-primary text-xs"
          role="status"
        >
          <div className="inline-flex items-center gap-2 flex-wrap">
            <BookmarkCheck size={15} className="shrink-0" aria-hidden="true" />
            <span>
              <strong>{inspectedCard.back_en}</strong>
              {inspectedCard.pos ? ` (${inspectedCard.pos})` : ""} đã có trong kho ôn tập:{" "}
              <em>{inspectedCard.front_vi}</em>
              {inspectedCard.note ? ` — ${inspectedCard.note}` : ""}
            </span>
          </div>
          <button
            type="button"
            className="p-1 rounded-md hover:bg-light-primary/15 dark:hover:bg-dark-primary/15 transition-colors"
            aria-label="Đóng thông tin từ đã lưu"
            onClick={() => setInspectedCard(null)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs ${
            feedback.type === "error"
              ? "bg-light-error-container/70 dark:bg-dark-error-container/35 border-light-error/40 dark:border-dark-error/40 text-light-error dark:text-dark-error"
              : "bg-light-primary/10 dark:bg-dark-primary/12 border-light-primary/30 dark:border-dark-primary/30 text-light-primary dark:text-dark-primary"
          }`}
          role="status"
        >
          <div className="inline-flex items-center gap-2 flex-wrap">
            <Check size={14} className="shrink-0" aria-hidden="true" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            className="p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            aria-label="Đóng thông báo"
            onClick={() => setFeedback(null)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {composerOpen && (
        <form
          className="mt-1 rounded-md bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-md border border-light-outline-variant/75 dark:border-dark-outline-variant/65 shadow-lg p-3.5 sm:p-4 space-y-3"
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setComposerOpen(false);
            }
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-light-primary/15 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary shrink-0">
                <BookmarkPlus size={14} aria-hidden="true" />
              </span>
              <span className="font-headline font-semibold text-sm text-light-on-surface dark:text-dark-on-surface truncate">
                Lưu từ vào kho ôn tập
              </span>
            </div>
            <button
              type="button"
              className="p-1 rounded-full text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors shrink-0"
              aria-label="Đóng form thêm từ vựng"
              onClick={() => setComposerOpen(false)}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 font-label text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <Type size={13} className="text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                <span>Từ / cụm từ tiếng Anh</span>
              </span>
              <input
                ref={wordInputRef}
                type="text"
                className={fieldInputClass}
                value={wordEn}
                onChange={(e) => setWordEn(e.target.value)}
                placeholder="VD: take into account"
                required
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 font-label text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span>Loại từ (tùy chọn)</span>
              </span>
              <input
                type="text"
                className={fieldInputClass}
                value={pos}
                onChange={(e) => setPos(e.target.value)}
                placeholder="VD: danh từ, động từ, tính từ, cụm động từ..."
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="flex items-center justify-between gap-2 font-label text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Languages size={13} className="text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                  <span>Nghĩa tiếng Việt</span>
                </span>
                {explaining ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-primary/12 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary text-[11px] font-medium whitespace-nowrap shrink-0">
                    <Loader2 size={11} className="animate-spin shrink-0" aria-hidden="true" />
                    <span>Đang tra nghĩa...</span>
                  </span>
                ) : (
                  aiSuggested && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-light-tertiary/12 dark:bg-dark-tertiary/15 border border-light-tertiary/25 dark:border-dark-tertiary/25 text-light-tertiary dark:text-dark-tertiary text-[11px] font-medium whitespace-nowrap shrink-0">
                      <Sparkles size={11} className="shrink-0" aria-hidden="true" />
                      <span>AI gợi ý</span>
                    </span>
                  )
                )}
              </span>
              <input
                ref={meaningInputRef}
                type="text"
                className={fieldInputClass}
                value={meaningVi}
                onChange={(e) => {
                  meaningDirtyRef.current = true;
                  setAiSuggested(false);
                  setMeaningVi(e.target.value);
                }}
                placeholder={explaining ? "Đang tra nghĩa theo ngữ cảnh câu..." : "VD: cân nhắc, tính đến"}
                required
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1.5 font-label text-xs font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <StickyNote size={13} className="text-light-primary dark:text-dark-primary shrink-0" aria-hidden="true" />
                <span>Ghi chú / ví dụ từ câu (tùy chọn)</span>
              </span>
              <textarea
                rows={3}
                className={`${fieldInputClass} playlist-scroll resize-y min-h-[68px]`}
                value={note}
                onChange={(e) => {
                  noteDirtyRef.current = true;
                  setNote(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                  }
                }}
                placeholder="VD: collocation, ví dụ câu trong ngữ cảnh..."
              />
            </label>
          </div>

          {duplicateCard && (
            <div
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-light-tertiary/12 dark:bg-dark-tertiary/15 border border-light-tertiary/30 dark:border-dark-tertiary/30 text-light-tertiary dark:text-dark-tertiary text-xs"
              role="status"
            >
              <BookmarkCheck size={14} className="shrink-0" aria-hidden="true" />
              <span>
                Từ <strong>{duplicateCard.back_en}</strong> đã có trong kho ôn tập (Nghĩa:{" "}
                <em>{duplicateCard.front_vi}</em>)
              </span>
            </div>
          )}

          <div className="pt-1 flex items-center justify-end gap-2.5">
            <button
              type="button"
              className="px-4 py-1.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high font-label text-xs font-semibold transition-all active:scale-95"
              onClick={() => setComposerOpen(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="btn-neon-primary inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-light-primary text-light-on-primary font-label text-xs font-semibold transition-all active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={saving || !wordEn.trim() || !meaningVi.trim() || Boolean(duplicateCard)}
            >
              <BookmarkPlus size={14} aria-hidden="true" />
              <span>{saving ? "Đang lưu..." : "Lưu vào kho"}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
