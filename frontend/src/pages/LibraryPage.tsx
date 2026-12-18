import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { api } from "../api/client";
import { LessonBookshelf } from "../components/LessonBookshelf";
import type { Lesson, RssPreset } from "../types";
import { handleGlowPointerMove, spawnNeonRipple } from "../utils/interactiveEffects";

type LessonFilter = "all" | "pending" | "completed";

interface LibraryPageProps {
  lessons: Lesson[];
  onRefreshLessons: () => Promise<void>;
  onOpenLesson: (id: number) => void;
}

export function LibraryPage({ lessons, onRefreshLessons, onOpenLesson }: LibraryPageProps) {
  const reduced = useReducedMotion();
  const [rssPresets, setRssPresets] = useState<RssPreset[]>([]);
  const [loadingRssId, setLoadingRssId] = useState<number | null>(null);
  const [autoFetching, setAutoFetching] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Search & filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [lessonFilter, setLessonFilter] = useState<LessonFilter>("all");
  const [rssCategoryFilter, setRssCategoryFilter] = useState<string>("all");

  // Add RSS source form & collapsible manual form
  const [showAddRss, setShowAddRss] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [newRssName, setNewRssName] = useState("");
  const [newRssUrl, setNewRssUrl] = useState("");
  const [newRssCategory, setNewRssCategory] = useState("Giao tiếp / Đời thường");
  const [newRssDesc, setNewRssDesc] = useState("");

  // Manual text form
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("Sưu tầm cá nhân");
  const [sourceUrl, setSourceUrl] = useState("");
  const [rawText, setRawText] = useState("");
  const [submittingText, setSubmittingText] = useState(false);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const completedCount = useMemo(
    () => lessons.filter((l) => l.status === "completed").length,
    [lessons]
  );
  const pendingCount = lessons.length - completedCount;

  const filteredLessons = useMemo(() => {
    return lessons.filter((lesson) => {
      if (lessonFilter === "pending" && lesson.status === "completed") return false;
      if (lessonFilter === "completed" && lesson.status !== "completed") return false;
      if (!normalizedQuery) return true;
      return (
        lesson.title.toLowerCase().includes(normalizedQuery) ||
        (lesson.author || "").toLowerCase().includes(normalizedQuery) ||
        (lesson.source_name || "").toLowerCase().includes(normalizedQuery)
      );
    });
  }, [lessons, lessonFilter, normalizedQuery]);

  // Pagination for saved lessons (2 shelves of 5 books per page)
  const PAGE_SIZE = 10;
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(filteredLessons.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLessons = filteredLessons.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const rssCategoryItems = useMemo(() => {
    const categories = Array.from(
      new Set(rssPresets.map((p) => p.category.trim()).filter(Boolean))
    );
    return [
      { id: "all", label: "Tất cả", badge: rssPresets.length },
      ...categories.map((cat) => ({
        id: cat,
        label: cat,
        badge: rssPresets.filter((p) => p.category.trim() === cat).length,
      })),
    ];
  }, [rssPresets]);

  const activeRssCategory =
    rssCategoryFilter === "all" ||
    rssPresets.some((p) => p.category.trim() === rssCategoryFilter)
      ? rssCategoryFilter
      : "all";

  const filteredRssPresets = useMemo(() => {
    if (activeRssCategory === "all") return rssPresets;
    return rssPresets.filter((p) => p.category.trim() === activeRssCategory);
  }, [rssPresets, activeRssCategory]);

  const manualWordCount = useMemo(() => {
    const trimmed = rawText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [rawText]);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [pendingDeleteLesson, setPendingDeleteLesson] = useState<Lesson | null>(null);
  const attemptedCoverKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const missing = paginatedLessons.filter((l) => {
      if (l.cover_url) return false;
      const key = l.cover_key || `lesson_${l.id}`;
      if (attemptedCoverKeysRef.current.has(key)) return false;
      return true;
    });
    if (missing.length === 0) return;

    const seenKeys = new Set<string>();
    const uniqueTargets: Lesson[] = [];
    for (const item of missing) {
      const key = item.cover_key || `lesson_${item.id}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        attemptedCoverKeysRef.current.add(key);
        uniqueTargets.push(item);
      }
    }

    (async () => {
      let generatedAny = false;
      for (const target of uniqueTargets) {
        if (cancelled) break;
        try {
          const res = await api.generateLessonCover(target.id, false);
          if (res.cover_url) generatedAny = true;
        } catch {
          // Ignore silent background cover generation failures
        }
      }
      if (!cancelled && generatedAny) {
        await onRefreshLessons();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [paginatedLessons, onRefreshLessons]);

  const handleRegenerateCover = async (lesson: Lesson) => {
    const res = await api.generateLessonCover(lesson.id, true);
    if (res.cover_url) {
      await onRefreshLessons();
      setStatusMsg(`Đã tạo ảnh bìa mới cho “${lesson.base_title || lesson.title}”.`);
    } else {
      setErrorMsg("Không thể tạo ảnh bìa lúc này (dịch vụ tạo ảnh đang bận). Vui lòng thử lại sau.");
    }
  };

  const loadRssSources = async () => {
    const sources = await api.getRssSources();
    setRssPresets(sources);
  };

  useEffect(() => {
    loadRssSources().catch(() => {});
  }, []);

  const handleFetchRss = async (preset: RssPreset) => {
    setLoadingRssId(preset.id);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.ingestRss(preset.url, preset.name, 1);
      await onRefreshLessons();
      setStatusMsg(
        `Đã tải và chia đoạn (~150 từ) thành công ${res.created_count} bài mới từ ${preset.name}!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể tải bài từ kênh tin này.");
    } finally {
      setLoadingRssId(null);
    }
  };

  const handleAutoFetchRss = async () => {
    setAutoFetching(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.autoIngestRss(3);
      await onRefreshLessons();
      if (res.created_count > 0) {
        setStatusMsg(
          `Lấy tự động thành công ${res.created_count} bài mới (~150 từ) từ ${res.sources_checked} kênh đang bật!`
        );
      } else {
        setStatusMsg(
          "Đã kiểm tra các kênh bật 'Tự động' — hiện chưa có bài mới hơn các bài đã lưu."
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi lấy bài tự động từ kênh tin.");
    } finally {
      setAutoFetching(false);
    }
  };

  const handleToggleAuto = async (preset: RssPreset) => {
    try {
      const updated = await api.toggleRssSource(preset.id, !preset.auto_fetch);
      setRssPresets((prev) => prev.map((p) => (p.id === preset.id ? updated : p)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể cập nhật trạng thái kênh tin.");
    }
  };

  const handleDeleteSource = async (preset: RssPreset) => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await api.deleteRssSource(preset.id);
      setRssPresets((prev) => prev.filter((p) => p.id !== preset.id));
      setStatusMsg(`Đã xóa kênh "${preset.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể xóa kênh tin.");
    }
  };

  const handleAddRssSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRssName.trim() || !newRssUrl.trim()) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const created = await api.createRssSource({
        name: newRssName.trim(),
        url: newRssUrl.trim(),
        category: newRssCategory.trim() || "Giao tiếp / Đời thường",
        description: newRssDesc.trim() || "Kênh bài đọc tự thêm phục vụ tự học cá nhân.",
        auto_fetch: true,
      });
      setRssPresets((prev) => [...prev, created]);
      setNewRssName("");
      setNewRssUrl("");
      setNewRssDesc("");
      setShowAddRss(false);
      setStatusMsg(`Đã thêm kênh "${created.name}" và bật lấy bài tự động!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể thêm kênh tin.");
    }
  };

  const handleIngestText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !rawText.trim()) return;
    setSubmittingText(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await api.ingestText({
        title: title.trim(),
        raw_text: rawText.trim(),
        source_name: "Tự nhập / Lời thoại",
        source_url: sourceUrl.trim(),
        author: author.trim() || "Sưu tầm cá nhân",
      });
      await onRefreshLessons();
      setTitle("");
      setRawText("");
      setSourceUrl("");
      setShowManualForm(false);
      setStatusMsg(
        `Đã tạo ${res.created_count} đoạn luyện dịch (~150 từ) và chuẩn bị sẵn gợi ý học tập!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi xử lý nội dung bài viết.");
    } finally {
      setSubmittingText(false);
    }
  };

  const openDeleteConfirm = (lesson: Lesson) => {
    setPendingDeleteLesson(lesson);
    deleteDialogRef.current?.showModal();
  };

  const confirmDelete = async () => {
    if (!pendingDeleteLesson) return;
    try {
      await api.deleteLesson(pendingDeleteLesson.id);
      await onRefreshLessons();
      setStatusMsg(`Đã xóa bài "${pendingDeleteLesson.title}".`);
    } finally {
      deleteDialogRef.current?.close();
      setPendingDeleteLesson(null);
    }
  };

  const autoEnabledCount = rssPresets.filter((p) => p.auto_fetch).length;

  const disclosureTransition = reduced
    ? { duration: 0.01 }
    : { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-gutter-lg">
        {/* Hero Header + Collapsible Manual / Transcript Import */}
        <section
          onPointerMove={handleGlowPointerMove}
          className="hero-aurora-bar glow-surface rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
            <div className="flex items-start sm:items-center gap-gutter-md">
              <div className="animate-ornament w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-light-primary/15 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-light-primary dark:text-dark-primary shadow-md shrink-0">
                <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                  library_books
                </span>
              </div>
              <div className="flex flex-col gap-1">
                <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                  Kho Bài Học &amp; Nguồn Đời Sống
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                  Quản lý bài luyện dịch (~150 từ/bài), lấy bài tự động từ kênh tin hoặc dán lời thoại từ kênh nghe nói.
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-expanded={showManualForm}
              aria-controls="manual-import-panel"
              onClick={(e) => {
                spawnNeonRipple(e);
                setShowManualForm((v) => !v);
              }}
              className="ripple-host btn-neon-primary inline-flex items-center justify-center gap-1.5 px-gutter-md py-2.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-md transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                {showManualForm ? "expand_less" : "podcasts"}
              </span>
              <span>{showManualForm ? "Thu gọn biểu mẫu" : "Thêm bài viết / Lời thoại"}</span>
            </button>
          </div>

          {/* Collapsible Manual Text / Podcast & YouTube Transcript Form */}
          <AnimatePresence initial={false}>
            {showManualForm && (
              <motion.form
                id="manual-import-panel"
                key="manual-import-panel"
                onSubmit={handleIngestText}
                initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                transition={disclosureTransition}
                style={{ overflow: "hidden" }}
                className="relative z-10 pt-gutter-md border-t border-light-outline-variant dark:border-dark-outline-variant grid grid-cols-1 md:grid-cols-12 gap-gutter-md"
              >
                <div className="md:col-span-5 flex flex-col gap-1">
                  <label
                    htmlFor="manual-title"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Tiêu đề bài học *
                  </label>
                  <input
                    id="manual-title"
                    type="text"
                    required
                    placeholder="Ví dụ: Cách giữ bình tĩnh khi làm việc từ xa"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                </div>

                <div className="md:col-span-3 flex flex-col gap-1">
                  <label
                    htmlFor="manual-author"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Tác giả / Kênh
                  </label>
                  <input
                    id="manual-author"
                    type="text"
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                </div>

                <div className="md:col-span-4 flex flex-col gap-1">
                  <label
                    htmlFor="manual-url"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Đường dẫn nguồn (nếu có)
                  </label>
                  <input
                    id="manual-url"
                    type="url"
                    placeholder="https://..."
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                </div>

                <div className="md:col-span-12 flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="manual-text"
                      className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    >
                      Nội dung tiếng Việt (nếu dài hơn 200 từ sẽ tự chia thành đoạn ngắn ~150 từ) *
                    </label>
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary tabular-nums">
                      {manualWordCount} / 150 từ
                    </span>
                  </div>
                  <textarea
                    id="manual-text"
                    rows={4}
                    required
                    placeholder="Dán đoạn văn bản tiếng Việt hoặc lời thoại từ video / radio..."
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-3 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                </div>

                <div className="md:col-span-12 flex items-center justify-end gap-gutter-sm">
                  <button
                    type="button"
                    onClick={() => setShowManualForm(false)}
                    className="px-4 py-2 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                  >
                    Đóng
                  </button>
                  <button
                    type="submit"
                    disabled={submittingText}
                    className="btn-neon-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-55"
                  >
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      add
                    </span>
                    <span>
                      {submittingText ? "Đang chia đoạn & chuẩn bị gợi ý..." : "Tạo bài luyện dịch (~150 từ)"}
                    </span>
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>
        </section>

        {/* Status / Error Banner */}
        <AnimatePresence>
          {statusMsg && (
            <motion.div
              key="library-status"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="xmas-bright-box rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-primary/40 dark:border-dark-primary/40 px-4 py-3 flex items-center justify-between gap-2 text-light-primary dark:text-dark-primary font-label text-label-lg"
            >
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  check_circle
                </span>
                <span>{statusMsg}</span>
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => setStatusMsg(null)}
                className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </motion.div>
          )}
          {errorMsg && (
            <motion.div
              key="library-error"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="rounded-xl bg-light-error-container dark:bg-dark-error-container border border-light-error/30 dark:border-dark-error/40 px-4 py-3 flex items-center justify-between gap-2 text-light-on-error-container dark:text-dark-on-error-container font-label text-label-lg"
            >
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  error
                </span>
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                aria-label="Đóng thông báo lỗi"
                onClick={() => setErrorMsg(null)}
                className="w-7 h-7 rounded-full flex items-center justify-center"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 1. Saved Lessons 3D Bookshelf (Full-Width) */}
        <section className="neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
                  shelves
                </span>
                <span>Kệ sách bài học đã lưu ({lessons.length})</span>
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                Bấm vào một cuốn sách trên kệ để mở xem nội dung và bắt đầu luyện dịch.
              </p>
            </div>
            {totalPages > 1 && (
              <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Trang {safePage} / {totalPages}
              </span>
            )}
          </div>

          {/* Search & Status Filter Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-gutter-sm p-3 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant">
            <div className="relative flex-1">
              <span
                className="material-symbols-outlined text-title-lg text-light-on-surface-variant dark:text-dark-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              >
                search
              </span>
              <label htmlFor="lesson-search" className="sr-only">
                Tìm kiếm bài học
              </label>
              <input
                id="lesson-search"
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Tìm bài học theo tiêu đề, tác giả hoặc nguồn..."
                className="w-full rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant pl-10 pr-4 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs" role="group" aria-label="Lọc bài học theo trạng thái">
              {(
                [
                  { id: "all", label: `Tất cả (${lessons.length})` },
                  { id: "pending", label: `Chưa xong (${pendingCount})` },
                  { id: "completed", label: `Đã hoàn thành (${completedCount})` },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={(e) => {
                    spawnNeonRipple(e);
                    setLessonFilter(chip.id);
                    setCurrentPage(1);
                  }}
                  className={`ripple-host px-3 py-1.5 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                    lessonFilter === chip.id
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                      : "bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          {paginatedLessons.length > 0 ? (
            <LessonBookshelf
              lessons={paginatedLessons}
              onOpenLesson={onOpenLesson}
              onRequestDelete={openDeleteConfirm}
              onRegenerateCover={handleRegenerateCover}
            />
          ) : (
            <div className="p-gutter-xl text-center rounded-lg border border-dashed border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low flex flex-col items-center gap-3">
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {lessons.length === 0
                  ? "Chưa có bài học nào trên kệ. Hãy lấy bài từ kênh tin hoặc dán văn bản ở phía trên!"
                  : "Không tìm thấy bài học nào khớp với bộ lọc hiện tại."}
              </p>
              {(searchQuery.trim() !== "" || lessonFilter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setLessonFilter("all");
                    setCurrentPage(1);
                  }}
                  className="px-3.5 py-1.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
                >
                  Đặt lại bộ lọc
                </button>
              )}
            </div>
          )}

          {totalPages > 1 && (
            <nav
              aria-label="Phân trang danh sách bài học"
              className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60"
            >
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Trang {safePage} / {totalPages} · {filteredLessons.length} bài học
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface disabled:opacity-45"
                >
                  <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                    arrow_back
                  </span>
                  <span>Trước</span>
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                  <button
                    key={pageNum}
                    type="button"
                    aria-current={pageNum === safePage ? "page" : undefined}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`px-3 py-1.5 rounded-md font-label text-label-sm tabular-nums ${
                      pageNum === safePage
                        ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                        : "bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
                    }`}
                  >
                    {pageNum}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface dark:text-dark-on-surface disabled:opacity-45"
                >
                  <span>Sau</span>
                  <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                    arrow_forward
                  </span>
                </button>
              </div>
            </nav>
          )}
        </section>

        {/* 2. Kênh tin tự động (RSS Sources) */}
        <section className="xmas-bright-box rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <span
                  className="material-symbols-outlined text-title-lg text-light-tertiary dark:text-dark-tertiary"
                  aria-hidden="true"
                >
                  rss_feed
                </span>
                <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Kênh tin tự động
                </h2>
              </div>
              <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Tự động tách đoạn ngắn <strong>~150 từ (130–170 từ)</strong> để bạn dễ dịch mỗi ngày. Bật <strong>Tự động</strong> cho kênh yêu thích để lấy bài mới chỉ với 1 bấm.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-gutter-xs shrink-0">
              <button
                type="button"
                disabled={autoFetching || autoEnabledCount === 0}
                onClick={(e) => {
                  spawnNeonRipple(e);
                  handleAutoFetchRss();
                }}
                className="ripple-host inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border border-light-primary/30 dark:border-dark-primary/40 font-label text-label-sm tabular-nums disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  download
                </span>
                <span>
                  {autoFetching ? "Đang tìm bài mới..." : `Lấy tự động (${autoEnabledCount})`}
                </span>
              </button>
              <button
                type="button"
                aria-expanded={showAddRss}
                aria-controls="add-rss-form"
                onClick={() => setShowAddRss((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm"
              >
                <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                  add
                </span>
                <span>Thêm kênh</span>
              </button>
            </div>
          </header>

          {/* Collapsible Add Feed Form */}
          <AnimatePresence initial={false}>
            {showAddRss && (
              <motion.form
                id="add-rss-form"
                key="add-rss-form"
                onSubmit={handleAddRssSource}
                initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                transition={disclosureTransition}
                style={{ overflow: "hidden" }}
                className="p-gutter-md rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-primary/35 dark:border-dark-primary/40 grid grid-cols-1 md:grid-cols-2 gap-gutter-sm"
              >
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="rss-name"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Tên kênh tin *
                  </label>
                  <input
                    id="rss-name"
                    type="text"
                    required
                    placeholder="Ví dụ: Tạp chí Đời Sống..."
                    value={newRssName}
                    onChange={(e) => setNewRssName(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="rss-url"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Đường dẫn kênh tin *
                  </label>
                  <input
                    id="rss-url"
                    type="url"
                    required
                    placeholder="https://.../rss"
                    value={newRssUrl}
                    onChange={(e) => setNewRssUrl(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="rss-cat"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Phong cách / Danh mục
                  </label>
                  <input
                    id="rss-cat"
                    type="text"
                    value={newRssCategory}
                    onChange={(e) => setNewRssCategory(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label
                    htmlFor="rss-desc"
                    className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  >
                    Mô tả ngắn
                  </label>
                  <input
                    id="rss-desc"
                    type="text"
                    placeholder="Văn phong gần gũi, dễ luyện dịch..."
                    value={newRssDesc}
                    onChange={(e) => setNewRssDesc(e.target.value)}
                    className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-1.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface"
                  />
                </div>
                <div className="md:col-span-2 flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAddRss(false)}
                    className="px-3 py-1.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="btn-neon-primary px-3.5 py-1.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
                  >
                    Lưu kênh
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Category / Style Filter */}
          {rssPresets.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {rssCategoryItems.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setRssCategoryFilter(cat.id)}
                  className={`px-3 py-1 rounded-full font-label text-label-sm tabular-nums transition-colors ${
                    activeRssCategory === cat.id
                      ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                      : "bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {cat.label} ({cat.badge})
                </button>
              ))}
            </div>
          )}

          {/* RSS Sources Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
            {filteredRssPresets.map((preset) => (
              <div
                key={preset.id}
                className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-3.5 flex items-center justify-between gap-3 flex-wrap"
              >
                <div className="min-w-[180px] flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                      {preset.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-tertiary dark:text-dark-tertiary font-label text-label-sm">
                      {preset.category}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
                    {preset.description}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <label
                    className={`inline-flex items-center gap-1.5 font-label text-label-sm cursor-pointer ${
                      preset.auto_fetch
                        ? "text-light-primary dark:text-dark-primary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    }`}
                    title="Chọn kênh này khi bấm Lấy tự động"
                  >
                    <input
                      type="checkbox"
                      checked={preset.auto_fetch}
                      onChange={() => handleToggleAuto(preset)}
                      className="rounded border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary focus:ring-light-primary dark:focus:ring-dark-primary"
                    />
                    <span>Tự động</span>
                  </label>

                  <button
                    type="button"
                    disabled={loadingRssId === preset.id}
                    onClick={() => handleFetchRss(preset)}
                    className="px-3 py-1.5 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:border-light-primary dark:hover:border-dark-primary disabled:opacity-50"
                  >
                    {loadingRssId === preset.id ? "Đang tải..." : "Tải 1 bài"}
                  </button>

                  <button
                    type="button"
                    aria-label={`Xóa kênh ${preset.name}`}
                    onClick={() => handleDeleteSource(preset)}
                    className="w-8 h-8 rounded-md flex items-center justify-center text-light-error dark:text-dark-error hover:bg-light-error-container dark:hover:bg-dark-error-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
                      delete
                    </span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Native <dialog> Confirmation */}
        <dialog ref={deleteDialogRef} aria-labelledby="delete-lesson-title">
          <h2 id="delete-lesson-title" className="font-headline text-title-lg mb-2">
            Xóa bài học này?
          </h2>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mb-4">
            Bài viết <strong>{pendingDeleteLesson?.title}</strong> cùng các bản nháp và thẻ ghi nhớ liên quan sẽ bị xóa khỏi máy của bạn.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              autoFocus
              onClick={() => deleteDialogRef.current?.close()}
              className="px-4 py-2 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={confirmDelete}
              className="px-4 py-2 rounded-md bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error font-label text-label-sm"
            >
              Xóa bài học
            </button>
          </div>
        </dialog>
      </div>
    </MotionConfig>
  );
}
