import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  BookMarked,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Send,
  Square,
  UploadCloud,
  Volume2,
} from "lucide-react";
import { api } from "../api/client";
import { HuggingFrameCat, PawBadgeIcon, ReadingCat, StudyCatMascot } from "../components/CartoonCats";
import { FocusTimer } from "../components/FocusTimer";
import type { Flashcard, Lesson, MqmError, ScoreSummary, StreakInfo } from "../types";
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
  const [focusMode, setFocusMode] = useState<"paragraph" | "sentence">("sentence");
  const [activeSentenceIdx, setActiveSentenceIdx] = useState(0);

  // Feature 1: TTS & Shadowing
  const [ttsLang, setTtsLang] = useState<"en-US" | "en-GB">("en-US");
  const [ttsRate, setTtsRate] = useState<number>(1.0);
  const [isSpeakingDraft, setIsSpeakingDraft] = useState(false);

  // Feature 2: Quick Save Flashcards from hints
  const [savedHintKeys, setSavedHintKeys] = useState<Record<string, boolean>>({});
  const [rightPaneTab, setRightPaneTab] = useState<"editor" | "history">("editor");

  // D2R state for current lesson (Step 2 only)
  const [round2Result, setRound2Result] = useState<{
    remaining_errors: MqmError[];
    score: ScoreSummary;
    native_polish: string;
    reference_translation: string;
    saved_cards: Flashcard[];
  } | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Restore matching draft and Round 1 / Round 2 history for current lesson + mode + sentence
  useEffect(() => {
    if (!lesson) return;
    setErrorMsg(null);
    setSyncMessage(null);
    setActiveSentenceIdx(0);
    setSavedHintKeys({});
    stopSpeaking();
    setIsSpeakingDraft(false);
  }, [lesson?.id]);

  const sentences = useMemo(() => {
    if (!lesson?.raw_text) return [];
    return lesson.raw_text
      .split(/(?<=[.!?…])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }, [lesson?.raw_text]);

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
    setDraftText(savedLocal ?? latestMatch?.user_translation ?? "");

    const r2 = [...matchingAttempts].reverse().find((a) => a.round === 2);

    setRound2Result(
      r2
        ? {
            remaining_errors: r2.mqm_errors,
            score: r2.score_summary,
            native_polish: r2.native_polish || "",
            reference_translation: r2.reference_translation || "",
            saved_cards: [],
          }
        : null
    );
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

  const handleQuickSaveHint = async (
    key: string,
    frontVi: string,
    backEn: string,
    note: string
  ) => {
    if (!lesson || savedHintKeys[key]) return;
    try {
      await api.createFlashcard({
        lesson_id: lesson.id,
        front_vi: frontVi,
        back_en: backEn,
        note,
      });
      setSavedHintKeys((prev) => ({ ...prev, [key]: true }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu thẻ nhanh.");
    }
  };

  const handleToggleSpeakDraft = () => {
    if (isSpeakingDraft) {
      stopSpeaking();
      setIsSpeakingDraft(false);
      return;
    }
    if (!draftText.trim()) return;
    speakText(draftText, {
      lang: ttsLang,
      rate: ttsRate,
      onStart: () => setIsSpeakingDraft(true),
      onEnd: () => setIsSpeakingDraft(false),
    });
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

  return (
    <div>
      {/* Mascot + 7-Day Mini Streak + Mini Focus Timer */}
      <div className="workspace-grid" style={{ marginBottom: 14, alignItems: "stretch" }}>
        <StudyCatMascot mood={catMood} />

        <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
          <div
            className="card"
            style={{
              padding: "10px 14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap",
            }}
          >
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
      <div
        className="card"
        style={{
          padding: "12px 18px",
          marginBottom: 18,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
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

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="badge badge-orange">{lesson.topic_domain || "Đời sống"}</span>
          <span className="badge badge-yellow">Văn phong: {lesson.topic_register}</span>
          <span className="badge badge-neutral">{lesson.word_count} từ tiếng Việt đã tách</span>
        </div>
      </div>

      {/* Main Split-Pane Workspace */}
      <div className="workspace-grid">
        {/* LEFT PANE: Vietnamese Passage & Scaffolding */}
        <section className="card" style={{ padding: 22 }} aria-label="Văn bản gốc và giàn giáo gợi ý">
          <div style={{ marginBottom: 12, display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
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

            {/* Feature 3: Sentence Focus Toggle */}
            <div style={{ display: "flex", gap: 5 }} role="group" aria-label="Chế độ đọc đoạn văn">
              <button
                type="button"
                className={`btn ${focusMode === "paragraph" ? "btn-primary" : "btn-outline"}`}
                style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                onClick={() => setFocusMode("paragraph")}
              >
                Cả đoạn
              </button>
              <button
                type="button"
                className={`btn ${focusMode === "sentence" ? "btn-primary" : "btn-outline"}`}
                style={{ padding: "5px 10px", fontSize: "0.78rem" }}
                onClick={() => setFocusMode("sentence")}
              >
                Từng câu
              </button>
            </div>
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
                          <span style={{ fontSize: "0.75rem", fontWeight: 700, color: isActive ? "var(--color-primary)" : isDone ? "#059669" : "#6B7280", marginRight: 6 }}>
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
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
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

          {/* Scaffolding Controls */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginTop: 22,
              marginBottom: 12,
              flexWrap: "wrap",
              gap: 10,
            }}
          >
            <h2 style={{ fontSize: "1.05rem", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
              <ReadingCat />
              <BookMarked size={18} color="var(--color-primary)" aria-hidden="true" />
              <span>Giàn giáo gợi ý (Scaffolding)</span>
            </h2>

            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className={`btn ${scaffoldingLevel === "full" ? "btn-primary" : "btn-outline"}`}
                style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                onClick={() => setScaffoldingLevel("full")}
              >
                <Eye size={14} aria-hidden="true" /> Đầy đủ
              </button>
              <button
                type="button"
                className={`btn ${scaffoldingLevel === "vocab_only" ? "btn-primary" : "btn-outline"}`}
                style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                onClick={() => setScaffoldingLevel("vocab_only")}
              >
                Chỉ từ vựng
              </button>
              <button
                type="button"
                className={`btn ${scaffoldingLevel === "hidden" ? "btn-primary" : "btn-outline"}`}
                style={{ padding: "5px 10px", fontSize: "0.8rem" }}
                onClick={() => setScaffoldingLevel("hidden")}
              >
                <EyeOff size={14} aria-hidden="true" /> Thử thách
              </button>
            </div>
          </div>

          {scaffoldingLevel === "hidden" ? (
            <div
              style={{
                padding: 18,
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface-amber)",
                border: "1px dashed var(--color-yellow-border)",
                color: "var(--color-amber)",
                fontSize: "0.92rem",
              }}
            >
              Đang bật chế độ <strong>Thử thách</strong> (giảm giàn giáo). Bạn hãy tự truy xuất từ vựng và cấu trúc câu trước khi mở lại gợi ý nếu cần!
            </div>
          ) : (
            <div>
              <div className="scaffolding-tabs" role="tablist" aria-label="Loại gợi ý">
                <button
                  type="button"
                  role="tab"
                  aria-selected={hintTab === "vocab"}
                  className={`btn ${hintTab === "vocab" ? "btn-amber" : "btn-outline"}`}
                  style={{ padding: "7px 14px", fontSize: "0.86rem" }}
                  onClick={() => setHintTab("vocab")}
                >
                  Collocations & CEFR ({lesson.vocab_hints.length})
                </button>
                {scaffoldingLevel === "full" && (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={hintTab === "grammar"}
                    className={`btn ${hintTab === "grammar" ? "btn-amber" : "btn-outline"}`}
                    style={{ padding: "7px 14px", fontSize: "0.86rem" }}
                    onClick={() => setHintTab("grammar")}
                  >
                    Khung câu ngữ pháp ({lesson.grammar_hints.length})
                  </button>
                )}
              </div>

              {hintTab === "vocab" && (
                <div>
                  {lesson.vocab_hints.map((vh, i) => {
                    const saveKey = `vocab-${lesson.id}-${i}`;
                    const isSaved = Boolean(savedHintKeys[saveKey]);
                    return (
                      <div key={i} className="hint-card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ color: "var(--color-text)" }}>{vh.vi_phrase}</strong>
                          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                            <span className="badge badge-neutral">{vh.pos}</span>
                            <span className="badge badge-orange">CEFR {vh.cefr_sense}</span>
                            <button
                              type="button"
                              className={`btn ${isSaved ? "btn-amber" : "btn-outline"}`}
                              style={{ padding: "3px 8px", fontSize: "0.75rem" }}
                              disabled={isSaved}
                              onClick={() =>
                                handleQuickSaveHint(saveKey, vh.vi_phrase, vh.en_suggestion, vh.collocation_note)
                              }
                            >
                              {isSaved ? <BookmarkCheck size={13} aria-hidden="true" /> : <BookmarkPlus size={13} aria-hidden="true" />}
                              <span>{isSaved ? "Đã lưu" : "Lưu thẻ"}</span>
                            </button>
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

              {hintTab === "grammar" && scaffoldingLevel === "full" && (
                <div>
                  {lesson.grammar_hints.map((gh, i) => {
                    const saveKey = `gram-${lesson.id}-${i}`;
                    const isSaved = Boolean(savedHintKeys[saveKey]);
                    return (
                      <div key={i} className="grammar-card">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span className="badge badge-orange">{gh.grammar_point}</span>
                          <button
                            type="button"
                            className={`btn ${isSaved ? "btn-amber" : "btn-outline"}`}
                            style={{ padding: "3px 8px", fontSize: "0.75rem" }}
                            disabled={isSaved}
                            onClick={() =>
                              handleQuickSaveHint(
                                saveKey,
                                gh.vi_trigger_sentence,
                                gh.structure_frame,
                                `${gh.grammar_point}: ${gh.usage_tip}`
                              )
                            }
                          >
                            {isSaved ? <BookmarkCheck size={13} aria-hidden="true" /> : <BookmarkPlus size={13} aria-hidden="true" />}
                            <span>{isSaved ? "Đã lưu" : "Lưu thẻ"}</span>
                          </button>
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
            </div>
          )}
        </section>

        {/* RIGHT PANE: Translation Editor & D2R Feedback */}
        <section className="card workspace-editor-sticky" style={{ padding: 22 }} aria-label="Không gian dịch và chấm lỗi D2R">
          {/* Mode Switcher: Làm bài vs Lịch sử đã sửa */}
          <div style={{ display: "flex", gap: 8, marginBottom: 14, borderBottom: "1px solid var(--color-border)", paddingBottom: 10 }}>
            <button
              type="button"
              className={`btn ${rightPaneTab === "editor" ? "btn-primary" : "btn-outline"}`}
              style={{ padding: "6px 14px", fontSize: "0.85rem" }}
              onClick={() => setRightPaneTab("editor")}
            >
              Làm bài hiện tại
            </button>
            <button
              type="button"
              className={`btn ${rightPaneTab === "history" ? "btn-amber" : "btn-outline"}`}
              style={{ padding: "6px 14px", fontSize: "0.85rem" }}
              onClick={() => setRightPaneTab("history")}
            >
              Lịch sử đã sửa ({lesson.attempts.length})
            </button>
          </div>

          {rightPaneTab === "history" ? (
            <div>
              {lesson.attempts.length === 0 ? (
                <div style={{ padding: 24, textAlign: "center", color: "var(--color-text-muted)", fontSize: "0.92rem" }}>
                  Bài này chưa có lịch sử chấm nào. Hãy viết bản dịch và bấm Lượt 1 hoặc Lượt 2!
                </div>
              ) : (
                <div style={{ display: "grid", gap: 14 }}>
                  {[...lesson.attempts].reverse().map((att) => {
                    const isSentence = Boolean(att.target_sentence?.trim());
                    return (
                      <div
                        key={att.id}
                        style={{
                          border: "1.5px solid var(--color-primary-border)",
                          borderRadius: "var(--radius-md)",
                          padding: 14,
                          background: att.round === 2 ? "var(--color-surface-warm)" : "#FFFFFF",
                        }}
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

                        <div style={{ fontSize: "0.9rem", background: "#FFFFFF", border: "1px solid var(--color-border)", borderRadius: "var(--radius-sm)", padding: "8px 10px", marginBottom: 8 }}>
                          <strong>Bản bạn đã dịch:</strong> {att.user_translation}
                        </div>

                        {att.native_polish && (
                          <div style={{ fontSize: "0.88rem", background: "var(--color-surface-amber)", border: "1px solid var(--color-yellow-border)", borderRadius: "var(--radius-sm)", padding: "8px 10px", marginBottom: 8 }}>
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
                            {att.native_polish}
                          </div>
                        )}

                        {att.reference_translation && (
                          <div style={{ fontSize: "0.88rem", background: "#FFFFFF", border: "1px dashed var(--color-primary-border)", borderRadius: "var(--radius-sm)", padding: "8px 10px", marginBottom: 8 }}>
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
                            {att.reference_translation}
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
              <span style={{ fontSize: "0.82rem", color: "var(--color-text-muted)" }}>
                {enWordCount} từ tiếng Anh • Tự động lưu nháp
              </span>
            </div>
            {focusMode === "sentence" && sentences[activeSentenceIdx] && (
              <div
                style={{
                  fontSize: "0.86rem",
                  background: "var(--color-yellow-soft)",
                  border: "1px solid var(--color-yellow-border)",
                  borderRadius: "var(--radius-sm)",
                  padding: "7px 10px",
                  color: "var(--color-text)",
                }}
              >
                <strong>Câu gốc:</strong> {sentences[activeSentenceIdx]}
              </div>
            )}
            <textarea
              id="translation-input"
              className="translation-textarea"
              placeholder="Hãy viết bản dịch tiếng Anh của bạn tại đây. Đừng ngại mắc lỗi ở Lượt 1 — AI sẽ chỉ ra vị trí cần cải thiện để bạn tự sửa lại ở Lượt 2..."
              value={draftText}
              onChange={(e) => handleDraftChange(e.target.value)}
            />
          </div>

          {/* Feature 1: TTS & Shadowing Bar */}
          {ttsAvailable && (
            <div className="tts-bar" aria-label="Nghe và luyện nói theo bài dịch">
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: "0.84rem", fontWeight: 600 }}>
                <Volume2 size={16} color="var(--color-primary)" aria-hidden="true" />
                <span>Nghe & Shadowing:</span>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <select
                  aria-label="Giọng đọc tiếng Anh"
                  className="form-select"
                  style={{ padding: "4px 8px", fontSize: "0.8rem" }}
                  value={ttsLang}
                  onChange={(e) => setTtsLang(e.target.value as "en-US" | "en-GB")}
                >
                  <option value="en-US">Giọng Mỹ (US)</option>
                  <option value="en-GB">Giọng Anh (UK)</option>
                </select>

                <select
                  aria-label="Tốc độ đọc"
                  className="form-select"
                  style={{ padding: "4px 8px", fontSize: "0.8rem" }}
                  value={ttsRate}
                  onChange={(e) => setTtsRate(Number(e.target.value))}
                >
                  <option value={0.8}>0.8x (Chậm)</option>
                  <option value={1.0}>1.0x (Chuẩn)</option>
                  <option value={1.2}>1.2x (Nhanh)</option>
                </select>

                <button
                  type="button"
                  className={`btn ${isSpeakingDraft ? "btn-danger-outline" : "btn-amber"}`}
                  style={{ padding: "5px 11px", fontSize: "0.8rem" }}
                  disabled={!draftText.trim() && !isSpeakingDraft}
                  onClick={handleToggleSpeakDraft}
                >
                  {isSpeakingDraft ? <Square size={13} aria-hidden="true" /> : <Volume2 size={14} aria-hidden="true" />}
                  <span>{isSpeakingDraft ? "Dừng đọc" : "Nghe bản dịch"}</span>
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              style={{
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                background: "var(--color-danger-soft)",
                color: "var(--color-danger)",
                marginBottom: 14,
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: "0.9rem",
              }}
            >
              <AlertTriangle size={17} aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Action Button (Step 2 only) */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting || !draftText.trim()}
              onClick={handleRound2Submit}
            >
              <Send size={17} aria-hidden="true" />
              <span>{submitting ? "Đang chấm & sửa bài..." : "Nộp bài: AI Chấm, Sửa & Tạo thẻ Anki"}</span>
            </button>
          </div>

          {/* Evaluation & Anki Cards with Hugging Cat */}
          {round2Result && (
            <div className="evaluation-cat-frame">
              <HuggingFrameCat />
              <div className="evaluation-cat-box">
                <h3 style={{ fontSize: "1.05rem", margin: "0 0 12px", display: "flex", alignItems: "center", gap: 8 }}>
                  <Award size={19} color="var(--color-primary)" aria-hidden="true" />
                  <span>Kết quả đánh giá & Gợi ý sửa</span>
                </h3>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <div className="hint-card" style={{ marginBottom: 0, textAlign: "center" }}>
                  <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>Accuracy</div>
                  <strong style={{ fontSize: "1.35rem", color: "var(--color-primary-hover)" }}>
                    {round2Result.score.accuracy_score ?? 85}/100
                  </strong>
                </div>
                <div className="hint-card" style={{ marginBottom: 0, textAlign: "center" }}>
                  <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>Fluency</div>
                  <strong style={{ fontSize: "1.35rem", color: "var(--color-amber)" }}>
                    {round2Result.score.fluency_score ?? 85}/100
                  </strong>
                </div>
                <div className="hint-card" style={{ marginBottom: 0, textAlign: "center" }}>
                  <div style={{ fontSize: "0.78rem", color: "var(--color-text-muted)" }}>Lỗi còn lại</div>
                  <strong style={{ fontSize: "1.05rem" }}>
                    {round2Result.score.major_count ?? 0} Major • {round2Result.score.minor_count ?? 0} Minor
                  </strong>
                </div>
              </div>

              {round2Result.score.summary && (
                <p style={{ fontSize: "0.92rem", color: "var(--color-text)", margin: "0 0 14px" }}>
                  {round2Result.score.summary}
                </p>
              )}

              {/* AI Polish on User's Own Draft */}
              {round2Result.native_polish && (
                <div
                  style={{
                    background: "var(--color-surface-warm)",
                    border: "1.5px solid var(--color-primary-border)",
                    borderRadius: "var(--radius-md)",
                    padding: 14,
                    marginBottom: 12,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--color-primary-hover)", fontSize: "0.94rem" }}>
                      ✨ Bản AI sửa & trau chuốt từ bài viết của bạn
                    </strong>
                    {ttsAvailable && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: "3px 9px", fontSize: "0.76rem" }}
                        onClick={() => speakText(round2Result.native_polish, { lang: ttsLang, rate: ttsRate })}
                      >
                        <Volume2 size={13} aria-hidden="true" />
                        <span>Nghe</span>
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: "0.95rem", lineHeight: 1.75, whiteSpace: "pre-line", color: "var(--color-text)" }}>
                    {round2Result.native_polish}
                  </div>
                </div>
              )}

              {/* Natural Reference Translation */}
              {round2Result.reference_translation && (
                <div
                  style={{
                    background: "var(--color-surface-amber)",
                    border: "1.5px solid var(--color-yellow-border)",
                    borderRadius: "var(--radius-md)",
                    padding: 14,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--color-amber)", fontSize: "0.94rem" }}>
                      📖 Bản dịch mẫu tự nhiên (Tham khảo đối chiếu)
                    </strong>
                    {ttsAvailable && !round2Result.reference_translation.startsWith("[Chế độ Offline]") && (
                      <button
                        type="button"
                        className="btn btn-outline"
                        style={{ padding: "3px 9px", fontSize: "0.76rem" }}
                        onClick={() => speakText(round2Result.reference_translation, { lang: ttsLang, rate: ttsRate })}
                      >
                        <Volume2 size={13} aria-hidden="true" />
                        <span>Nghe</span>
                      </button>
                    )}
                  </div>
                  <div style={{ fontSize: "0.95rem", lineHeight: 1.75, whiteSpace: "pre-line", color: "var(--color-text)" }}>
                    {round2Result.reference_translation}
                  </div>
                </div>
              )}

              {round2Result.remaining_errors.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <strong style={{ fontSize: "0.9rem", display: "block", marginBottom: 8 }}>
                    Điểm bạn có thể tự trau chuốt thêm:
                  </strong>
                  {round2Result.remaining_errors.map((err, i) => (
                    <div key={i} className="hint-card">
                      <strong>{err.span_error}</strong> ({err.category} • {err.severity}): {err.hint_to_fix}
                    </div>
                  ))}
                </div>
              )}

              {round2Result.saved_cards.length > 0 && (
                <div
                  style={{
                    background: "var(--color-surface-warm)",
                    border: "1px solid var(--color-primary-border)",
                    borderRadius: "var(--radius-md)",
                    padding: 14,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10,
                      marginBottom: 10,
                    }}
                  >
                    <strong>Thẻ Anki L1 → L2 vừa trích xuất ({round2Result.saved_cards.length})</strong>
                    <div style={{ display: "flex", gap: 8 }}>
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
                  </div>

                  {syncMessage && (
                    <div style={{ fontSize: "0.86rem", marginBottom: 8, color: "var(--color-primary-hover)", fontWeight: 600 }}>
                      {syncMessage}
                    </div>
                  )}

                  {round2Result.saved_cards.map((card) => (
                    <div
                      key={card.id}
                      style={{
                        background: "#FFFFFF",
                        border: "1px solid var(--color-border)",
                        borderRadius: "var(--radius-sm)",
                        padding: "8px 12px",
                        marginBottom: 6,
                        fontSize: "0.88rem",
                      }}
                    >
                      <div>
                        <strong>Mặt trước (VI):</strong> {card.front_vi}
                      </div>
                      <div style={{ color: "var(--color-primary-hover)", fontWeight: 600 }}>
                        <strong>Mặt sau (EN):</strong> {card.back_en}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {round2Result.saved_cards.length === 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--color-success)", fontSize: "0.9rem" }}>
                  <CheckCircle2 size={17} aria-hidden="true" />
                  <span>Bài học đã hoàn thành. Xem lại toàn bộ thẻ đã lưu tại tab Ôn Tập & Anki.</span>
                </div>
              )}
              </div>
            </div>
          )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
