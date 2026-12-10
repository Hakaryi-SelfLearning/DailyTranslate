import { useEffect, useMemo, useRef, useState } from "react";
import { BookmarkCheck, BookmarkPlus, Check, Plus, X } from "lucide-react";
import type { Flashcard, VocabHint } from "../types";

interface SolutionVocabTextProps {
  text: string;
  lessonId: number;
  savedCards: Flashcard[];
  vocabHints?: VocabHint[];
  onSaveCard: (payload: {
    lesson_id: number;
    front_vi: string;
    back_en: string;
    note: string;
  }) => Promise<Flashcard>;
  compact?: boolean;
}

type Segment =
  | { type: "saved"; text: string; card: Flashcard }
  | { type: "word"; text: string }
  | { type: "plain"; text: string };

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeTerm(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function splitUnmatchedWords(chunk: string): Segment[] {
  const parts: Segment[] = [];
  const wordRegex = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = wordRegex.exec(chunk)) !== null) {
    if (match.index > lastIdx) {
      parts.push({ type: "plain", text: chunk.slice(lastIdx, match.index) });
    }
    parts.push({ type: "word", text: match[0] });
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < chunk.length) {
    parts.push({ type: "plain", text: chunk.slice(lastIdx) });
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
    return { segments: splitUnmatchedWords(text), matchedCount: 0 };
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
      segments.push(...splitUnmatchedWords(text.slice(lastIndex, match.index)));
    }
    const matchedText = match[0];
    const card = termMap.get(normalizeTerm(matchedText));
    if (card) {
      matchedIds.add(card.id);
      segments.push({ type: "saved", text: matchedText, card });
    } else {
      segments.push(...splitUnmatchedWords(matchedText));
    }
    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < text.length) {
    segments.push(...splitUnmatchedWords(text.slice(lastIndex)));
  }

  return { segments, matchedCount: matchedIds.size };
}

export function SolutionVocabText({
  text,
  lessonId,
  savedCards,
  vocabHints = [],
  onSaveCard,
  compact = false,
}: SolutionVocabTextProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const meaningInputRef = useRef<HTMLInputElement | null>(null);
  const wordInputRef = useRef<HTMLInputElement | null>(null);

  const [composerOpen, setComposerOpen] = useState(false);
  const [wordEn, setWordEn] = useState("");
  const [meaningVi, setMeaningVi] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [inspectedCard, setInspectedCard] = useState<Flashcard | null>(null);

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
  }, [text, lessonId]);

  const openComposerForTerm = (rawTerm: string) => {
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

    setInspectedCard(null);
    setFeedback(null);
    setWordEn(cleaned);
    setMeaningVi(hintMatch ? hintMatch.vi_phrase : "");
    setNote(hintMatch ? hintMatch.collocation_note : "");
    setComposerOpen(true);

    requestAnimationFrame(() => {
      meaningInputRef.current?.focus();
    });
  };

  const openBlankComposer = () => {
    setInspectedCard(null);
    setFeedback(null);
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
    if (!selection || selection.isCollapsed) return;
    const selectedText = selection.toString().trim();
    if (selectedText.length < 2 || selectedText.length > 120) return;
    if (
      containerRef.current &&
      selection.anchorNode &&
      selection.focusNode &&
      containerRef.current.contains(selection.anchorNode) &&
      containerRef.current.contains(selection.focusNode)
    ) {
      openComposerForTerm(selectedText);
    }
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
        onMouseUp={handleMouseUp}
      >
        {segments.map((seg, idx) => {
          if (seg.type === "saved") {
            return (
              <button
                key={`${idx}-${seg.text}`}
                type="button"
                className="ws-vocab-token ws-vocab-token--saved"
                title={`Đã có trong kho ôn tập: ${seg.card.front_vi}`}
                onClick={() => {
                  setInspectedCard(seg.card);
                  setComposerOpen(false);
                  setFeedback(null);
                }}
              >
                {seg.text}
                <Check size={11} className="ws-vocab-token__check" aria-hidden="true" />
              </button>
            );
          }

          if (seg.type === "word") {
            return (
              <button
                key={`${idx}-${seg.text}`}
                type="button"
                className="ws-vocab-token"
                title={`Nhấp để thêm "${seg.text}" vào kho ôn tập`}
                onClick={() => openComposerForTerm(seg.text)}
              >
                {seg.text}
              </button>
            );
          }

          return <span key={idx}>{seg.text}</span>;
        })}
      </div>

      <div className="ws-solution-vocab__toolbar">
        <span className="ws-solution-vocab__hint">
          Nhấp vào từ hoặc bôi đen cụm từ để thêm vào kho ôn tập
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
              Thêm từ vựng vào kho ôn tập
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
              <span>Nghĩa tiếng Việt</span>
              <input
                ref={meaningInputRef}
                type="text"
                className="input"
                value={meaningVi}
                onChange={(e) => setMeaningVi(e.target.value)}
                placeholder="VD: cân nhắc, tính đến"
                required
              />
            </label>
          </div>

          <label className="ws-vocab-composer__field">
            <span>Ghi chú / ngữ cảnh (tùy chọn)</span>
            <input
              type="text"
              className="input"
              value={note}
              onChange={(e) => setNote(e.target.value)}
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
