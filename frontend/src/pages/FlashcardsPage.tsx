import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Layers, Sparkles, Trash2, UploadCloud, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { api } from "../api/client";
import { SleepingCat } from "../components/CartoonCats";
import { SwapCard } from "../components/pin-ui";
import type { Flashcard, TopicDeck } from "../types";

export function FlashcardsPage() {
  const reduced = useReducedMotion();
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [topicSyncing, setTopicSyncing] = useState(false);
  const [topicDecks, setTopicDecks] = useState<TopicDeck[] | null>(null);
  const [selectedSyncLessonId, setSelectedSyncLessonId] = useState<number | null>(null);

  const lessonOptions = useMemo(() => {
    const map = new Map<number, { lesson_id: number; lesson_title: string; count: number }>();
    for (const c of cards) {
      const existing = map.get(c.lesson_id);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(c.lesson_id, {
          lesson_id: c.lesson_id,
          lesson_title: c.lesson_title || `Bài #${c.lesson_id}`,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [cards]);

  useEffect(() => {
    if (lessonOptions.length === 0) {
      setSelectedSyncLessonId(null);
      return;
    }
    if (selectedSyncLessonId === null || !lessonOptions.some((o) => o.lesson_id === selectedSyncLessonId)) {
      setSelectedSyncLessonId(lessonOptions[0].lesson_id);
    }
  }, [lessonOptions, selectedSyncLessonId]);

  const loadCards = useCallback(async () => {
    const data = await api.listFlashcards();
    setCards(data);
    setReviewIndex((idx) => (data.length === 0 ? 0 : Math.min(idx, data.length - 1)));
  }, []);

  useEffect(() => {
    loadCards().catch(() => {});
  }, [loadCards]);

  const handleSyncAll = async () => {
    setSyncing(true);
    setSyncStatus(null);
    try {
      const res = await api.ankiSync();
      setSyncStatus(res.message || `Đã đồng bộ ${res.synced_count} thẻ sang Anki (FSRS)!`);
      await loadCards();
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : "Lỗi đồng bộ AnkiConnect.");
    } finally {
      setSyncing(false);
    }
  };

  const handleTopicSync = async () => {
    setTopicSyncing(true);
    setSyncStatus(null);
    try {
      const targetLessonId = selectedSyncLessonId ?? lessonOptions[0]?.lesson_id ?? null;
      const targetCardIds =
        targetLessonId !== null
          ? cards.filter((c) => c.lesson_id === targetLessonId).map((c) => c.id)
          : undefined;
      const res = await api.syncFlashcardsToSupabase(targetCardIds, targetLessonId);
      setTopicDecks(res.decks);
      setSyncStatus(res.message);
      if (res.supabase_synced) {
        await loadCards();
      }
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : "Lỗi gom chủ đề / đồng bộ Supabase.");
    } finally {
      setTopicSyncing(false);
    }
  };

  const handleDeleteAll = async () => {
    if (!cards.length) return;
    if (!window.confirm(`Bạn có chắc muốn xóa toàn bộ ${cards.length} thẻ trong kho ôn tập?`)) {
      return;
    }
    try {
      const res = await api.deleteAllFlashcards();
      setTopicDecks(null);
      setSyncStatus(`Đã xóa toàn bộ ${res.deleted_count} thẻ khỏi kho ôn tập.`);
      await loadCards();
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : "Lỗi khi xóa toàn bộ thẻ.");
    }
  };

  const handleExportCsv = () => {
    const rows = cards.map(
      (c) =>
        `"${c.front_vi.replace(/"/g, '""')}";"${c.back_en.replace(/"/g, '""')}${
          c.note ? ` — ${c.note.replace(/"/g, '""')}` : ""
        }"`
    );
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "daily_translate_anki_cards.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFlip = useCallback(() => {
    setFlipped((f) => !f);
  }, []);

  const handlePrev = useCallback(() => {
    if (cards.length === 0) return;
    setFlipped(false);
    setReviewIndex((i) => (i - 1 + cards.length) % cards.length);
  }, [cards.length]);

  const handleNext = useCallback(() => {
    if (cards.length === 0) return;
    setFlipped(false);
    setReviewIndex((i) => (i + 1) % cards.length);
  }, [cards.length]);

  useEffect(() => {
    if (cards.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);
      if (isTyping) return;

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
      } else if (e.code === "Space" || e.key === " ") {
        if (tag === "BUTTON" || tag === "A") return;
        e.preventDefault();
        handleFlip();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cards.length, handleFlip, handleNext, handlePrev]);

  const safeIndex = cards.length > 0 ? Math.min(reviewIndex, cards.length - 1) : 0;
  const activeCard = cards[safeIndex] ?? null;
  const syncedCount = cards.filter((c) => c.anki_synced).length;

  return (
    <MotionConfig reducedMotion="user">
      <div style={{ display: "grid", gap: 20 }}>
        {/* Header & Sync Controls */}
        <section
          className="card"
          style={{
            padding: 20,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            background: "var(--color-mascot-bg)",
            borderColor: "var(--color-primary-border)",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <SleepingCat />
            <div>
              <h1 style={{ fontSize: "1.2rem", margin: "0 0 4px" }}>Kho Thẻ Lỗi L1 → L2 & AnkiConnect (FSRS)</h1>
              <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
                Mặt trước là cụm tiếng Việt ngữ cảnh, mặt sau là collocation/cấu trúc tiếng Anh chuẩn để duy trì chiều truy xuất chủ động.
              </p>
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" className="btn btn-outline" onClick={handleExportCsv} disabled={!cards.length}>
              <Download size={16} aria-hidden="true" />
              <span>Xuất CSV cho Anki</span>
            </button>
            {lessonOptions.length > 1 && (
              <select
                className="select"
                aria-label="Chọn bài để gom và sync Supabase"
                value={selectedSyncLessonId ?? ""}
                onChange={(e) => setSelectedSyncLessonId(Number(e.target.value))}
                style={{ width: "auto", maxWidth: 240, padding: "8px 12px", fontSize: "0.86rem" }}
              >
                {lessonOptions.map((opt, idx) => (
                  <option key={opt.lesson_id} value={opt.lesson_id}>
                    {idx === 0 ? "Mới nhất: " : ""}
                    {opt.lesson_title} ({opt.count})
                  </option>
                ))}
              </select>
            )}
            <button type="button" className="btn btn-amber" onClick={handleTopicSync} disabled={topicSyncing || !cards.length}>
              <Sparkles size={16} aria-hidden="true" />
              <span>{topicSyncing ? "AI đang gom & đồng bộ..." : "Tạo thẻ chủ đề & Sync Mobile"}</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={handleSyncAll} disabled={syncing || !cards.length}>
              <UploadCloud size={16} aria-hidden="true" />
              <span>{syncing ? "Đang đồng bộ..." : "Đẩy thẻ mới sang Anki"}</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleDeleteAll}
              disabled={!cards.length}
              style={{ color: "var(--color-danger)", borderColor: "var(--color-danger-border)" }}
              title="Xóa toàn bộ thẻ trong kho"
            >
              <Trash2 size={16} aria-hidden="true" />
              <span>Xóa toàn bộ</span>
            </button>
          </div>
        </section>

        <AnimatePresence>
          {syncStatus && (
            <motion.div
              key="anki-sync-status"
              className="card"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              style={{
                padding: "12px 16px",
                background: "var(--color-yellow-soft)",
                borderColor: "var(--color-yellow-border)",
                color: "var(--color-amber)",
                fontWeight: 600,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <span>{syncStatus}</span>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: "4px 8px", fontSize: "0.8rem" }}
                onClick={() => setSyncStatus(null)}
                aria-label="Đóng thông báo"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* AI Topic-Grouped Decks Preview */}
        {topicDecks && topicDecks.length > 0 && (
          <section className="card" style={{ padding: 20 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Layers size={18} color="var(--color-primary)" aria-hidden="true" />
                <h2 style={{ fontSize: "1.06rem", margin: 0 }}>
                  Bộ thẻ theo chủ đề ({topicDecks.length} nhóm)
                </h2>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: "5px 10px", fontSize: "0.82rem" }}
                onClick={() => setTopicDecks(null)}
                aria-label="Đóng xem trước bộ thẻ chủ đề"
              >
                <X size={14} aria-hidden="true" />
                <span>Đóng</span>
              </button>
            </div>
            <div style={{ display: "grid", gap: 14 }}>
              {topicDecks.map((deck, dIdx) => (
                <div
                  key={`${deck.topic}-${dIdx}`}
                  style={{
                    padding: 14,
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--color-primary-border)",
                    background: "var(--color-surface-warm)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6 }}>
                    <strong style={{ fontSize: "0.98rem", color: "var(--color-primary-hover)" }}>{deck.topic}</strong>
                    <span className="badge badge-yellow">{deck.cards.length} thẻ</span>
                  </div>
                  {deck.description && (
                    <p style={{ margin: "0 0 10px", fontSize: "0.84rem", color: "var(--color-text-muted)" }}>
                      {deck.description}
                    </p>
                  )}
                  <div style={{ display: "grid", gap: 8 }}>
                    {deck.cards.map((c) => (
                      <div
                        key={c.source_card_id}
                        style={{
                          padding: "10px 12px",
                          borderRadius: "var(--radius-sm)",
                          background: "var(--color-surface)",
                          color: "var(--color-text)",
                          border: "1px solid var(--color-border)",
                          fontSize: "0.86rem",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ color: "var(--color-primary)" }}>{c.word_en}</strong>
                          <span style={{ fontWeight: 600 }}>{c.meaning_vi}</span>
                        </div>
                        {c.example_en && (
                          <div style={{ marginTop: 4, color: "var(--color-text)" }}>
                            <strong>Ví dụ:</strong> {c.example_en}
                          </div>
                        )}
                        {c.grammar_note && (
                          <div style={{ marginTop: 2, color: "var(--color-text-muted)", fontSize: "0.82rem" }}>
                            <strong>Ngữ pháp:</strong> {c.grammar_note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Interactive Active Recall Deck */}
        {activeCard ? (
          <section className="card" style={{ padding: 24, textAlign: "center" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
                fontSize: "0.85rem",
                color: "var(--color-text-muted)",
                marginBottom: 14,
              }}
            >
              <span>
                Ôn tập nhanh tại chỗ • Thẻ {safeIndex + 1} / {cards.length}
              </span>
              <span className={`badge ${activeCard.anki_synced ? "badge-success" : "badge-neutral"}`}>
                {activeCard.anki_synced && <CheckCircle2 size={12} aria-hidden="true" />}
                <span>{activeCard.anki_synced ? "Đã vào Anki" : "Chưa đồng bộ"}</span>
              </span>
            </div>

            <SwapCard
              cardKey={activeCard.id}
              flipped={flipped}
              onFlip={handleFlip}
              onPrev={handlePrev}
              onNext={handleNext}
              frontLabel="Mặt trước (Tiếng Việt — Bấm để lật)"
              backLabel="Mặt sau (Tiếng Anh)"
              prevLabel="Thẻ trước"
              nextLabel="Thẻ tiếp theo"
              flipLabel="Lật thẻ"
              front={
                <>
                  <div
                    style={{
                      fontSize: "1.24rem",
                      fontWeight: 700,
                      lineHeight: 1.5,
                      color: "var(--color-text)",
                    }}
                  >
                    {activeCard.front_vi}
                  </div>
                  {activeCard.lesson_title && (
                    <div
                      style={{
                        fontSize: "0.82rem",
                        color: "var(--color-text-muted)",
                        marginTop: 4,
                      }}
                    >
                      Nguồn: {activeCard.lesson_title}
                    </div>
                  )}
                </>
              }
              back={
                <>
                  <div
                    style={{
                      fontSize: "1.24rem",
                      fontWeight: 700,
                      lineHeight: 1.5,
                      color: "var(--color-primary-hover)",
                    }}
                  >
                    {activeCard.back_en}
                  </div>
                  {activeCard.note && (
                    <div
                      style={{
                        fontSize: "0.92rem",
                        lineHeight: 1.6,
                        color: "var(--color-text-muted)",
                        maxWidth: 520,
                      }}
                    >
                      {activeCard.note}
                    </div>
                  )}
                  {activeCard.lesson_title && (
                    <div
                      style={{
                        fontSize: "0.8rem",
                        color: "var(--color-text-subtle)",
                        marginTop: 2,
                      }}
                    >
                      Nguồn: {activeCard.lesson_title}
                    </div>
                  )}
                </>
              }
              footer={
                <span style={{ fontSize: "0.78rem", color: "var(--color-text-subtle)" }}>
                  Phím tắt:{" "}
                  <kbd
                    style={{
                      padding: "1px 6px",
                      borderRadius: 6,
                      border: "1px solid var(--color-border)",
                      background: "var(--color-surface-warm)",
                      color: "var(--color-text-muted)",
                      fontSize: "0.74rem",
                    }}
                  >
                    Space
                  </kbd>{" "}
                  để lật •{" "}
                  <kbd
                    style={{
                      padding: "1px 6px",
                      borderRadius: 6,
                      border: "1px solid var(--color-border)",
                      background: "var(--color-surface-warm)",
                      color: "var(--color-text-muted)",
                      fontSize: "0.74rem",
                    }}
                  >
                    ←
                  </kbd>{" "}
                  /{" "}
                  <kbd
                    style={{
                      padding: "1px 6px",
                      borderRadius: 6,
                      border: "1px solid var(--color-border)",
                      background: "var(--color-surface-warm)",
                      color: "var(--color-text-muted)",
                      fontSize: "0.74rem",
                    }}
                  >
                    →
                  </kbd>{" "}
                  để chuyển thẻ
                </span>
              }
            />
          </section>
        ) : (
          <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--color-text-muted)" }}>
            Chưa có thẻ nào. Hãy hoàn thành Lượt 2 (Revise) ở một bài dịch để hệ thống tự trích xuất thẻ từ lỗi của bạn!
          </div>
        )}

        {/* Card Table */}
        {cards.length > 0 && (
          <section className="card" style={{ padding: 22 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
                marginBottom: 12,
              }}
            >
              <h2 style={{ fontSize: "1.05rem", margin: 0 }}>Tất cả thẻ đã lưu ({cards.length})</h2>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <span className="badge badge-success">Đã vào Anki: {syncedCount}</span>
                <span className="badge badge-neutral">Chưa đồng bộ: {cards.length - syncedCount}</span>
              </div>
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              <AnimatePresence initial={false}>
                {cards.map((c, idx) => {
                  const isActive = activeCard?.id === c.id;
                  return (
                    <motion.div
                      key={c.id}
                      layout={!reduced}
                      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={reduced ? { opacity: 0 } : { opacity: 0, x: -12 }}
                      transition={{ duration: 0.2, delay: reduced ? 0 : Math.min(idx * 0.02, 0.16) }}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        padding: "11px 14px",
                        border: `1px solid ${isActive ? "var(--color-primary-border)" : "var(--color-border)"}`,
                        background: isActive ? "var(--color-surface-amber)" : "var(--color-surface-warm)",
                        borderRadius: "var(--radius-md)",
                        flexWrap: "wrap",
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <div style={{ fontWeight: 700, color: "var(--color-text)" }}>{c.front_vi}</div>
                        <div style={{ color: "var(--color-primary-hover)", fontWeight: 600 }}>{c.back_en}</div>
                        {c.note && (
                          <div style={{ fontSize: "0.82rem", color: "var(--color-text-muted)", marginTop: 2 }}>
                            {c.note}
                          </div>
                        )}
                        {c.lesson_title && (
                          <div style={{ fontSize: "0.78rem", color: "var(--color-text-subtle)", marginTop: 2 }}>
                            Nguồn: {c.lesson_title}
                          </div>
                        )}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-outline"
                          style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                          onClick={() => {
                            setFlipped(false);
                            setReviewIndex(idx);
                          }}
                        >
                          {isActive ? "Đang ôn" : "Ôn thẻ"}
                        </button>
                        <span className={`badge ${c.anki_synced ? "badge-success" : "badge-neutral"}`}>
                          {c.anki_synced && <CheckCircle2 size={12} aria-hidden="true" />}
                          <span>{c.anki_synced ? "Đã vào Anki" : "Chưa đồng bộ"}</span>
                        </span>
                        <button
                          type="button"
                          className="btn btn-danger-outline"
                          style={{ padding: "5px 8px" }}
                          aria-label={`Xóa thẻ ${c.front_vi}`}
                          onClick={async () => {
                            await api.deleteFlashcard(c.id);
                            await loadCards();
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </section>
        )}
      </div>
    </MotionConfig>
  );
}
