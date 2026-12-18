import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { api } from "../api/client";
import type { Flashcard, TopicDeck } from "../types";
import {
  handleGlowPointerMove,
  handleTiltPointerLeave,
  handleTiltPointerMove,
  spawnNeonRipple,
} from "../utils/interactiveEffects";
import { isTtsSupported, speakText } from "../utils/tts";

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
  const [confirmClearAll, setConfirmClearAll] = useState(false);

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
    if (
      selectedSyncLessonId === null ||
      !lessonOptions.some((o) => o.lesson_id === selectedSyncLessonId)
    ) {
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
      setSyncStatus(res.message || `Đã gửi ${res.synced_count} thẻ vào ứng dụng thẻ nhớ!`);
      await loadCards();
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : "Chưa kết nối được ứng dụng thẻ nhớ.");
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
      setSyncStatus(err instanceof Error ? err.message : "Lỗi khi gom chủ đề & đồng bộ điện thoại.");
    } finally {
      setTopicSyncing(false);
    }
  };

  const handleConfirmDeleteAll = async () => {
    if (!cards.length) return;
    try {
      const res = await api.deleteAllFlashcards();
      setTopicDecks(null);
      setConfirmClearAll(false);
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
          c.pos ? ` (${c.pos.replace(/"/g, '""')})` : ""
        }${c.note ? ` — ${c.note.replace(/"/g, '""')}` : ""}"`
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
  const progressPct = cards.length > 0 ? Math.round(((safeIndex + 1) / cards.length) * 100) : 0;
  const ttsAvailable = isTtsSupported();

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-gutter-lg">
        {/* 1. Sync & Management Toolbar + Result Banner */}
        <section
          onPointerMove={handleGlowPointerMove}
          className="neon-hero-panel glow-surface rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
            <div className="flex items-start sm:items-center gap-gutter-md">
              <div className="animate-ornament w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-light-primary/15 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-light-primary dark:text-dark-primary shadow-md shrink-0">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  style
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                  Kho Thẻ Ghi Nhớ &amp; Ôn Tập Thông Minh
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                  Ôn tập chủ động từ tiếng Việt sang tiếng Anh, tự động gom nhóm theo chủ đề để học trên điện thoại và máy tính.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                disabled={!cards.length}
                onClick={(e) => {
                  spawnNeonRipple(e);
                  handleExportCsv();
                }}
                className="ripple-host inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm shadow-sm transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 disabled:opacity-45"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  download
                </span>
                <span>Xuất tệp bảng tính</span>
              </button>

              {!confirmClearAll ? (
                <button
                  type="button"
                  disabled={!cards.length}
                  onClick={() => setConfirmClearAll(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-error dark:text-dark-error font-label text-label-sm transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 disabled:opacity-45"
                >
                  <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                    delete_sweep
                  </span>
                  <span>Xóa toàn bộ thẻ</span>
                </button>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleConfirmDeleteAll}
                    className="px-3 py-1.5 rounded-md bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-sm"
                  >
                    Xác nhận xóa hết ({cards.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearAll(false)}
                    className="px-2.5 py-1.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
                  >
                    Hủy
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Lesson Picker + Mobile Sync & Anki Push Controls */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <div className="flex flex-wrap items-center gap-gutter-sm">
              <label
                htmlFor="sync-lesson-select"
                className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Bài học gom chủ đề:
              </label>
              <select
                id="sync-lesson-select"
                disabled={lessonOptions.length === 0}
                value={selectedSyncLessonId ?? ""}
                onChange={(e) => setSelectedSyncLessonId(Number(e.target.value))}
                className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface max-w-[280px]"
              >
                {lessonOptions.length === 0 ? (
                  <option value="">Chưa có bài học nào</option>
                ) : (
                  lessonOptions.map((opt, idx) => (
                    <option key={opt.lesson_id} value={opt.lesson_id}>
                      {idx === 0 ? "Mới nhất: " : ""}
                      {opt.lesson_title} ({opt.count} thẻ)
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-sm">
              <button
                type="button"
                disabled={topicSyncing || !cards.length}
                onClick={(e) => {
                  spawnNeonRipple(e);
                  handleTopicSync();
                }}
                className="ripple-host neon-amber-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-md font-label text-label-sm disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  cloud_sync
                </span>
                <span>
                  {topicSyncing ? "Đang gom nhóm & gửi..." : "Gom chủ đề & Gửi lên điện thoại"}
                </span>
              </button>

              <button
                type="button"
                disabled={syncing || !cards.length}
                onClick={(e) => {
                  spawnNeonRipple(e);
                  handleSyncAll();
                }}
                className="ripple-host neon-gradient-btn inline-flex items-center gap-1.5 px-4 py-2 rounded-md font-label text-label-sm disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  bolt
                </span>
                <span>
                  {syncing ? "Đang gửi thẻ..." : "Gửi thẻ mới sang ứng dụng thẻ nhớ"}
                </span>
              </button>
            </div>
          </div>

          {/* Sync Result Notification Area */}
          <AnimatePresence>
            {syncStatus && (
              <motion.div
                key="sync-banner"
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="xmas-bright-box relative z-10 rounded-lg bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/90 border border-light-outline-variant dark:border-dark-outline-variant px-4 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-label-lg text-light-primary dark:text-dark-primary"
                    aria-hidden="true"
                  >
                    check_circle
                  </span>
                  <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                    {syncStatus}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Đóng thông báo"
                  onClick={() => setSyncStatus(null)}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                >
                  <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                    close
                  </span>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </section>

        {/* Main 2-Column Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-start">
          {/* LEFT COLUMN (7 cols): Active Recall 3D Stage + All Saved Cards */}
          <div className="lg:col-span-7 flex flex-col gap-gutter-lg">
            {/* 3. Active Recall Interactive 3D Flashcard */}
            {activeCard ? (
              <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-lg flex flex-col gap-gutter-md">
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                      Ôn tập chủ động
                    </span>
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                      Thẻ {safeIndex + 1} / {cards.length}
                    </span>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm ${
                      activeCard.anki_synced
                        ? "text-light-primary dark:text-dark-primary"
                        : "text-light-tertiary dark:text-dark-tertiary"
                    }`}
                  >
                    {activeCard.anki_synced ? "✓ Đã vào Anki" : "Chưa đồng bộ"}
                  </span>
                </header>

                {/* Flowing Gradient Progress Bar */}
                <div className="w-full h-2 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-low overflow-hidden">
                  <div
                    className="neon-progress-fill h-full rounded-full transition-all duration-surface-enter"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {/* 3D Perspective Tilt & Flip Card */}
                <div className="perspective-stage">
                  <div
                    onPointerMove={(e) => handleTiltPointerMove(e, 4)}
                    onPointerLeave={handleTiltPointerLeave}
                    className="transition-transform duration-ambient-glow ease-ambient-glow"
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={handleFlip}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleFlip();
                        }
                      }}
                      aria-label="Thẻ ôn tập 3D, nhấn phím cách hoặc chạm để lật"
                      className={`card-3d-inner relative w-full min-h-[260px] cursor-pointer ${
                        flipped ? "is-flipped" : ""
                      }`}
                    >
                      {/* FRONT: Vietnamese Prompt */}
                      <article
                        onPointerMove={handleGlowPointerMove}
                        className="card-3d-face glow-surface neon-glass-card absolute inset-0 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg flex flex-col justify-between"
                      >
                        <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-secondary dark:text-dark-secondary">
                              Mặt trước · Tiếng Việt
                            </span>
                            {activeCard.pos && (
                              <span className="px-2.5 py-0.5 rounded-full bg-light-tertiary/15 dark:bg-dark-tertiary/15 border border-light-tertiary/30 dark:border-dark-tertiary/30 font-label text-label-sm text-light-tertiary dark:text-dark-tertiary">
                                {activeCard.pos}
                              </span>
                            )}
                          </div>
                          {activeCard.lesson_title && (
                            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate max-w-[220px]">
                              {activeCard.lesson_title}
                            </span>
                          )}
                        </div>

                        <div className="relative z-10 my-auto text-center flex flex-col items-center gap-2 py-4">
                          <h2 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface text-balance">
                            {activeCard.front_vi}
                          </h2>
                          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Hãy tự nhớ lại cụm tiếng Anh tự nhiên trước khi lật thẻ.
                          </p>
                        </div>

                        <footer className="relative z-10 flex items-center justify-between pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span>Nhấn vào thẻ hoặc phím cách để lật</span>
                          <span className="text-light-primary dark:text-dark-primary">Việt → Anh</span>
                        </footer>
                      </article>

                      {/* BACK: English Answer + Note */}
                      <article
                        onPointerMove={handleGlowPointerMove}
                        className="card-3d-face card-3d-back glow-surface neon-glass-card absolute inset-0 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-primary/50 dark:border-dark-primary/50 p-gutter-lg flex flex-col justify-between"
                      >
                        <div className="relative z-10 flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary">
                              Mặt sau · Tiếng Anh
                            </span>
                            {activeCard.pos && (
                              <span className="px-2.5 py-0.5 rounded-full bg-light-tertiary/15 dark:bg-dark-tertiary/15 border border-light-tertiary/30 dark:border-dark-tertiary/30 font-label text-label-sm text-light-tertiary dark:text-dark-tertiary">
                                {activeCard.pos}
                              </span>
                            )}
                          </div>
                          {activeCard.lesson_title && (
                            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate max-w-[220px]">
                              {activeCard.lesson_title}
                            </span>
                          )}
                        </div>

                        <div className="relative z-10 my-auto flex flex-col items-center text-center gap-2 py-3">
                          <div className="flex items-center justify-center gap-2 flex-wrap">
                            <h2 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-primary dark:text-dark-primary">
                              {activeCard.back_en}
                            </h2>
                            {ttsAvailable && (
                              <button
                                type="button"
                                aria-label="Nghe phát âm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  speakText(activeCard.back_en.split("/")[0], { lang: "en-US" });
                                }}
                                className="w-9 h-9 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center text-light-primary dark:text-dark-primary hover:scale-105 transition-transform"
                              >
                                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                                  volume_up
                                </span>
                              </button>
                            )}
                          </div>
                          {activeCard.note && (
                            <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface max-w-md text-balance">
                              {activeCard.note}
                            </p>
                          )}
                        </div>

                        <footer className="relative z-10 flex items-center justify-between pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          <span>Phím tắt: ← Trước · Phím cách Lật · → Tiếp</span>
                          <span className="text-light-tertiary dark:text-dark-tertiary">
                            Diễn đạt tự nhiên
                          </span>
                        </footer>
                      </article>
                    </div>
                  </div>
                </div>

                {/* Active Recall Navigation Controls */}
                <div className="flex flex-wrap items-center justify-between gap-gutter-sm pt-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnNeonRipple(e);
                      handlePrev();
                    }}
                    className="ripple-host inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface active:scale-95"
                  >
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      arrow_back
                    </span>
                    <span>Thẻ trước (←)</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      spawnNeonRipple(e);
                      handleFlip();
                    }}
                    className="ripple-host neon-gradient-btn inline-flex items-center gap-1.5 px-5 py-2.5 rounded-md font-label text-label-lg"
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      autorenew
                    </span>
                    <span>Lật thẻ (Phím cách)</span>
                  </button>

                  <button
                    type="button"
                    onClick={(e) => {
                      spawnNeonRipple(e);
                      handleNext();
                    }}
                    className="ripple-host inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface active:scale-95"
                  >
                    <span>Thẻ tiếp theo (→)</span>
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                </div>
              </section>
            ) : (
              <div className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-xl text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Chưa có thẻ ghi nhớ nào. Hãy hoàn thành một bài dịch hoặc bấm “Lưu thẻ” từ gợi ý để hệ thống lưu lại cụm từ hay cho bạn!
              </div>
            )}

            {/* 4. All Saved Cards List */}
            {cards.length > 0 && (
              <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
                <header className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    Danh sách tất cả thẻ đã lưu ({cards.length})
                  </h2>
                  <div className="flex items-center gap-2 font-label text-label-sm tabular-nums">
                    <span className="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary">
                      Đã đồng bộ: {syncedCount}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-tertiary dark:text-dark-tertiary">
                      Chưa đồng bộ: {cards.length - syncedCount}
                    </span>
                  </div>
                </header>

                <div className="flex flex-col gap-gutter-sm">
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
                          transition={{
                            duration: 0.2,
                            delay: reduced ? 0 : Math.min(idx * 0.02, 0.16),
                          }}
                          className={`rounded-lg border p-3.5 flex items-center justify-between gap-3 flex-wrap transition-colors ${
                            isActive
                              ? "bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-primary dark:border-dark-primary"
                              : "bg-light-surface-container-low/60 dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant"
                          }`}
                        >
                          <div className="flex-1 min-w-[200px]">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                                {c.front_vi}
                              </span>
                              {c.pos && (
                                <span className="px-2 py-0.5 rounded-full bg-light-tertiary/15 dark:bg-dark-tertiary/15 border border-light-tertiary/30 dark:border-dark-tertiary/30 font-label text-label-sm text-light-tertiary dark:text-dark-tertiary">
                                  {c.pos}
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-mono-md text-light-primary dark:text-dark-primary mt-0.5">
                              {c.back_en}
                            </div>
                            {c.note && (
                              <div className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                                {c.note}
                              </div>
                            )}
                            {c.lesson_title && (
                              <div className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant opacity-80 mt-0.5">
                                Nguồn: {c.lesson_title}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setFlipped(false);
                                setReviewIndex(idx);
                              }}
                              className={`px-3 py-1 rounded-md border font-label text-label-sm ${
                                isActive
                                  ? "bg-light-primary dark:bg-dark-primary border-transparent text-light-on-primary dark:text-dark-on-primary"
                                  : "bg-light-surface-container-lowest dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
                              }`}
                            >
                              {isActive ? "Đang ôn" : "Ôn thẻ"}
                            </button>

                            <span
                              className={`px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm ${
                                c.anki_synced
                                  ? "text-light-primary dark:text-dark-primary"
                                  : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                              }`}
                            >
                              {c.anki_synced ? "Đã vào Anki" : "Chưa đồng bộ"}
                            </span>

                            <button
                              type="button"
                              aria-label={`Xóa thẻ ${c.front_vi}`}
                              onClick={async () => {
                                await api.deleteFlashcard(c.id);
                                await loadCards();
                              }}
                              className="w-8 h-8 rounded-md flex items-center justify-center text-light-error dark:text-dark-error hover:bg-light-error-container dark:hover:bg-dark-error-container transition-colors"
                            >
                              <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                                delete
                              </span>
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

          {/* RIGHT COLUMN (5 cols): 2. Topic Grouped Deck Preview */}
          <aside className="lg:col-span-5 neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  auto_awesome
                </span>
                <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Bộ thẻ theo chủ đề
                </h2>
              </div>
              {topicDecks && topicDecks.length > 0 && (
                <div className="flex items-center gap-2">
                  <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                    {topicDecks.length} nhóm
                  </span>
                  <button
                    type="button"
                    aria-label="Đóng xem trước bộ thẻ chủ đề"
                    onClick={() => setTopicDecks(null)}
                    className="w-7 h-7 rounded-full flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                  >
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      close
                    </span>
                  </button>
                </div>
              )}
            </header>

            {topicDecks && topicDecks.length > 0 ? (
              <div className="flex flex-col gap-gutter-md">
                {topicDecks.map((deck, dIdx) => (
                  <div
                    key={`${deck.topic}-${dIdx}`}
                    style={{ animationDelay: `${dIdx * 60}ms` }}
                    className="stagger-item rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                          {deck.topic}
                        </h3>
                        {deck.description && (
                          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {deck.description}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 px-2.5 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                        {deck.cards.length} thẻ
                      </span>
                    </div>

                    <div className="flex flex-col gap-2 pt-1">
                      {deck.cards.map((c) => (
                        <div
                          key={c.source_card_id}
                          className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container p-3 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono text-mono-md text-light-primary dark:text-dark-primary">
                              {c.word_en}
                            </span>
                            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              {c.meaning_vi}
                            </span>
                          </div>
                          {c.example_en && (
                            <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface italic">
                              “{c.example_en}”
                            </p>
                          )}
                          {c.grammar_note && (
                            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                              <strong>Ghi chú:</strong> {c.grammar_note}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-dashed border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg text-center flex flex-col items-center gap-2">
                <span
                  className="material-symbols-outlined text-headline-sm text-light-tertiary dark:text-dark-tertiary"
                  aria-hidden="true"
                >
                  workspaces
                </span>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Chọn bài học ở thanh phía trên và bấm <strong>“Gom chủ đề &amp; Gửi lên điện thoại”</strong> để trợ lý tự phân loại thẻ theo nhóm ý nghĩa, kèm ví dụ và ghi chú ngữ pháp.
                </p>
              </div>
            )}
          </aside>
        </div>
      </div>
    </MotionConfig>
  );
}
