import { useEffect, useMemo, useRef, useState } from "react";
import { BookmarkCheck, BookmarkPlus, Check, Loader2, Plus, TextSelect, X } from "lucide-react";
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

  const [composerOpen, setComposerOpen] = useState(false);
  const [wordEn, setWordEn] = useState("");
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
    setInspectedCard(null);
    setFeedback(null);
    setWordEn(cleaned);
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
    setExplaining(false);
    setInspectedCard(null);
    setFeedback(null);
    setRangeAnchor(null);
    setWordEn("");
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
        note: note.trim(),
      });
      setComposerOpen(false);
      setWordEn("");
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

  return (
    <div className="ws-solution-vocab">
      <div
        ref={containerRef}
        className={compact ? "ws-solution-prose ws-solution-prose--compact" : "ws-result-prose ws-solution-prose"}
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
                className={`ws-vocab-token ws-vocab-token--saved ${
                  isAnchor ? "ws-vocab-token--anchor" : ""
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
                {seg.text}
                <Check size={11} className="ws-vocab-token__check" aria-hidden="true" />
              </span>
            );
          }

          if (seg.type === "word") {
            return (
              <span
                key={`${idx}-${seg.start}`}
                role="button"
                tabIndex={0}
                className={`ws-vocab-token ${isAnchor ? "ws-vocab-token--anchor" : ""}`}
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

      <div className="ws-solution-vocab__toolbar">
        <span className="ws-solution-vocab__hint">
          {phraseMode
            ? rangeAnchor
              ? "Đang chọn cụm từ: nhấp từ cuối cụm để hoàn tất"
              : "Đang chọn cụm từ: nhấp từ đầu tiên của cụm"
            : "Bôi đen hoặc bật Chọn cụm từ để lưu cả cụm; nhấp 1 từ để lưu nhanh"}
        </span>
        <div className="ws-solution-vocab__actions">
          {matchedCount > 0 && (
            <span className="badge badge-success" title="Số từ/cụm từ trong bài giải đã có sẵn trong kho ôn tập">
              <BookmarkCheck size={12} aria-hidden="true" />
              <span>{matchedCount} từ đã lưu</span>
            </span>
          )}
          <button
            type="button"
            className={`btn ${phraseMode ? "btn-amber" : "btn-outline"} ws-solution-vocab__add-btn`}
            aria-pressed={phraseMode}
            onClick={() => {
              setPhraseMode((prev) => {
                const next = !prev;
                if (!next) setRangeAnchor(null);
                else setRangeAnchor(null);
                return next;
              });
            }}
          >
            <TextSelect size={13} aria-hidden="true" />
            <span>{phraseMode ? "Đang chọn cụm..." : "Chọn cụm từ"}</span>
          </button>
          <button
            type="button"
            className="btn btn-outline ws-solution-vocab__add-btn"
            onClick={openBlankComposer}
          >
            <Plus size={13} aria-hidden="true" />
            <span>Thêm từ vựng</span>
          </button>
        </div>
      </div>

      {inspectedCard && (
        <div className="ws-vocab-status-pill" role="status">
          <div className="ws-vocab-status-pill__content">
            <BookmarkCheck size={15} aria-hidden="true" />
            <span>
              <strong>{inspectedCard.back_en}</strong> đã có trong kho ôn tập:{" "}
              <em>{inspectedCard.front_vi}</em>
              {inspectedCard.note ? ` — ${inspectedCard.note}` : ""}
            </span>
          </div>
          <button
            type="button"
            className="ws-vocab-icon-btn"
            aria-label="Đóng thông tin từ đã lưu"
            onClick={() => setInspectedCard(null)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {feedback && (
        <div
          className={`ws-vocab-status-pill ${
            feedback.type === "error" ? "ws-vocab-status-pill--error" : ""
          }`}
          role="status"
        >
          <div className="ws-vocab-status-pill__content">
            <Check size={14} aria-hidden="true" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            className="ws-vocab-icon-btn"
            aria-label="Đóng thông báo"
            onClick={() => setFeedback(null)}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      )}

      {composerOpen && (
        <form
          className="ws-vocab-composer"
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setComposerOpen(false);
            }
          }}
        >
          <div className="ws-vocab-composer__header">
            <span className="ws-vocab-composer__title">
              <BookmarkPlus size={14} aria-hidden="true" />
              Thêm từ / cụm từ vào kho ôn tập
            </span>
            <button
              type="button"
              className="ws-vocab-icon-btn"
              aria-label="Đóng form thêm từ vựng"
              onClick={() => setComposerOpen(false)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>

          <div className="ws-vocab-composer__grid">
            <label className="ws-vocab-composer__field">
              <span>Từ / cụm từ tiếng Anh</span>
              <input
                ref={wordInputRef}
                type="text"
                className="input"
                value={wordEn}
                onChange={(e) => setWordEn(e.target.value)}
                placeholder="VD: take into account"
                required
              />
            </label>
            <label className="ws-vocab-composer__field">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span>Nghĩa tiếng Việt</span>
                {explaining && (
                  <span style={{ fontWeight: 500, color: "var(--color-primary)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Loader2 size={12} className="spin" aria-hidden="true" />
                    Đang tự lấy nghĩa...
                  </span>
                )}
              </span>
              <input
                ref={meaningInputRef}
                type="text"
                className="input"
                value={meaningVi}
                onChange={(e) => {
                  meaningDirtyRef.current = true;
                  setMeaningVi(e.target.value);
                }}
                placeholder={explaining ? "Đang tra nghĩa theo ngữ cảnh câu..." : "VD: cân nhắc, tính đến"}
                required
              />
            </label>
          </div>

          <label className="ws-vocab-composer__field">
            <span>Ghi chú / ví dụ từ câu (tùy chọn)</span>
            <input
              type="text"
              className="input"
              value={note}
              onChange={(e) => {
                noteDirtyRef.current = true;
                setNote(e.target.value);
              }}
              placeholder="VD: collocation, ví dụ câu..."
            />
          </label>

          {duplicateCard && (
            <div className="ws-vocab-composer__dup" role="status">
              <BookmarkCheck size={14} aria-hidden="true" />
              <span>
                Từ <strong>{duplicateCard.back_en}</strong> đã có trong kho ôn tập (Nghĩa:{" "}
                <em>{duplicateCard.front_vi}</em>)
              </span>
            </div>
          )}

          <div className="ws-vocab-composer__footer">
            <button
              type="button"
              className="btn btn-outline"
              style={{ padding: "5px 10px", fontSize: "0.8rem" }}
              onClick={() => setComposerOpen(false)}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ padding: "5px 12px", fontSize: "0.8rem" }}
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
