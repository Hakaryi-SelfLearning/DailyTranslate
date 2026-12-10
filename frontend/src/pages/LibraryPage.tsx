import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, FilePlus2, Plus, Rss, Sparkles, Trash2 } from "lucide-react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import { api } from "../api/client";
import { LibraryCat } from "../components/CartoonCats";
import { LessonBookshelf } from "../components/LessonBookshelf";
import { Chips, SearchCard, type ChipItem } from "../components/pin-ui";
import type { Lesson, RssPreset } from "../types";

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
  const [showManualForm, setShowManualForm] = useState(true);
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

  const lessonFilterItems: ChipItem[] = useMemo(() => {
    const completedCount = lessons.filter((l) => l.status === "completed").length;
    const pendingCount = lessons.length - completedCount;
    return [
      { id: "all", label: "Tất cả", badge: lessons.length },
      { id: "pending", label: "Chưa xong", badge: pendingCount },
      { id: "completed", label: "Đã hoàn thành", badge: completedCount },
    ];
  }, [lessons]);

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

  const rssCategoryItems: ChipItem[] = useMemo(() => {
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

  // Native <dialog> for delete lesson confirmation
  const deleteDialogRef = useRef<HTMLDialogElement>(null);
  const [pendingDeleteLesson, setPendingDeleteLesson] = useState<Lesson | null>(null);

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
      setStatusMsg(`Đã tải và tách từ (~150 từ) thành công ${res.created_count} bài mới từ ${preset.name}!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể tải RSS.");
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
          `Nạp tự động thành công ${res.created_count} bài mới (~150 từ) từ ${res.sources_checked} nguồn đang bật!`
        );
      } else {
        setStatusMsg("Đã kiểm tra các nguồn bật 'Nạp tự động' — hiện chưa có bài mới hơn các bài đã lưu.");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi nạp tự động từ RSS.");
    } finally {
      setAutoFetching(false);
    }
  };

  const handleToggleAuto = async (preset: RssPreset) => {
    try {
      const updated = await api.toggleRssSource(preset.id, !preset.auto_fetch);
      setRssPresets((prev) => prev.map((p) => (p.id === preset.id ? updated : p)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể cập nhật trạng thái nguồn.");
    }
  };

  const handleDeleteSource = async (preset: RssPreset) => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await api.deleteRssSource(preset.id);
      setRssPresets((prev) => prev.filter((p) => p.id !== preset.id));
      setStatusMsg(`Đã xóa nguồn "${preset.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể xóa nguồn RSS.");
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
        category: newRssCategory.trim(),
        description: newRssDesc.trim() || "Nguồn RSS tự thêm phục vụ tự học cá nhân.",
        auto_fetch: true,
      });
      setRssPresets((prev) => [...prev, created]);
      setNewRssName("");
      setNewRssUrl("");
      setNewRssDesc("");
      setShowAddRss(false);
      setStatusMsg(`Đã thêm nguồn "${created.name}" và bật Nạp tự động!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể thêm nguồn RSS.");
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
        source_name: "Tự nhập / Transcript",
        source_url: sourceUrl.trim(),
        author: author.trim() || "Sưu tầm cá nhân",
      });
      await onRefreshLessons();
      setTitle("");
      setRawText("");
      setSourceUrl("");
      setStatusMsg(`Đã tạo ${res.created_count} đoạn luyện dịch (~150 từ) và sinh giàn giáo gợi ý!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi khi xử lý văn bản.");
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
      <div style={{ display: "grid", gap: 20 }}>
        <section
          className="card"
          style={{
            padding: "14px 20px",
            display: "flex",
            alignItems: "center",
            gap: 14,
            background: "var(--color-mascot-bg)",
            borderColor: "var(--color-primary-border)",
          }}
        >
          <LibraryCat />
          <div>
            <h1 style={{ fontSize: "1.15rem", margin: "0 0 2px" }}>Kho Bài Học & Nguồn Đời Sống</h1>
            <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--color-text-muted)" }}>
              Mèo Cam đã sẵn sàng giúp bạn nạp bài ~150 từ mỗi ngày để giữ chuỗi streak thật nhẹ nhàng!
            </p>
          </div>
        </section>

        <AnimatePresence>
          {statusMsg && (
            <motion.div
              key="library-status"
              className="card"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              style={{
                padding: "12px 16px",
                background: "var(--color-success-soft)",
                borderColor: "var(--color-success-border)",
                color: "var(--color-success)",
                fontWeight: 600,
              }}
            >
              {statusMsg}
            </motion.div>
          )}
          {errorMsg && (
            <motion.div
              key="library-error"
              className="card"
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              style={{
                padding: "12px 16px",
                background: "var(--color-danger-soft)",
                borderColor: "var(--color-danger-border)",
                color: "var(--color-danger)",
                fontWeight: 600,
              }}
            >
              {errorMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Saved Lessons Bookshelf */}
        <section className="card" style={{ padding: 22 }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              marginBottom: 14,
            }}
          >
            <div>
              <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Kệ sách bài học đã lưu ({lessons.length})</h2>
              <p style={{ margin: "4px 0 0", fontSize: "0.84rem", color: "var(--color-text-muted)" }}>
                Bấm vào một cuốn sách để mở xem nội dung, sau đó chọn mở bài học để luyện dịch.
              </p>
            </div>
            {totalPages > 1 && (
              <span style={{ fontSize: "0.84rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
                Trang {safePage} / {totalPages}
              </span>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gap: 12,
              marginBottom: 18,
            }}
          >
            <SearchCard
              value={searchQuery}
              onChange={(nextQuery) => {
                setSearchQuery(nextQuery);
                setCurrentPage(1);
              }}
              placeholder="Tìm bài học theo tiêu đề, tác giả hoặc nguồn..."
              resultCount={filteredLessons.length}
              resultLabel="bài"
              shortcut
              ariaLabel="Tìm kiếm bài học"
            />

            <Chips
              mode="single"
              size="sm"
              items={lessonFilterItems}
              value={lessonFilter}
              onChange={(next) => {
                if (next === "all" || next === "pending" || next === "completed") {
                  setLessonFilter(next);
                  setCurrentPage(1);
                }
              }}
              ariaLabel="Lọc bài học theo trạng thái"
            />
          </div>

          {paginatedLessons.length > 0 ? (
            <LessonBookshelf
              lessons={paginatedLessons}
              onOpenLesson={onOpenLesson}
              onRequestDelete={openDeleteConfirm}
            />
          ) : (
            <div
              style={{
                padding: "28px 18px",
                textAlign: "center",
                borderRadius: "var(--radius-md)",
                border: "1px dashed var(--color-border-strong)",
                background: "var(--color-surface-warm)",
                color: "var(--color-text-muted)",
              }}
            >
              <p style={{ margin: "0 0 10px", fontSize: "0.92rem" }}>
                {lessons.length === 0
                  ? "Chưa có bài học nào trên kệ. Hãy nạp từ RSS hoặc dán văn bản ở bên dưới!"
                  : "Không tìm thấy bài học nào khớp với bộ lọc hiện tại."}
              </p>
              {(searchQuery.trim() !== "" || lessonFilter !== "all") && (
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "6px 12px", fontSize: "0.84rem" }}
                  onClick={() => {
                    setSearchQuery("");
                    setLessonFilter("all");
                    setCurrentPage(1);
                  }}
                >
                  Đặt lại bộ lọc
                </button>
              )}
            </div>
          )}

          {totalPages > 1 && (
            <nav
              aria-label="Phân trang danh sách bài học"
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 8,
                marginTop: 18,
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Trang trước
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                <button
                  key={pageNum}
                  type="button"
                  className={`btn ${pageNum === safePage ? "btn-primary" : "btn-outline"}`}
                  style={{ padding: "6px 12px", fontSize: "0.85rem", minWidth: 38 }}
                  aria-current={pageNum === safePage ? "page" : undefined}
                  onClick={() => setCurrentPage(pageNum)}
                >
                  {pageNum}
                </button>
              ))}

              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: "6px 12px", fontSize: "0.85rem" }}
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Trang sau
              </button>
            </nav>
          )}
        </section>

        {/* Bottom Row: RSS Management + Manual Paste */}
        <div className="workspace-grid">
          {/* RSS Presets & Auto-Fetch */}
          <section className="card" style={{ padding: 22 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap", marginBottom: 8 }}>
              <h2 style={{ fontSize: "1.1rem", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <Rss size={19} color="var(--color-primary)" aria-hidden="true" />
                <span>Nguồn bài đời sống & giao tiếp</span>
              </h2>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "6px 11px", fontSize: "0.82rem" }}
                  aria-expanded={showAddRss}
                  aria-controls="add-rss-panel"
                  onClick={() => setShowAddRss((v) => !v)}
                >
                  <Plus size={15} aria-hidden="true" />
                  <span>Thêm nguồn</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: "6px 13px", fontSize: "0.84rem" }}
                  disabled={autoFetching || autoEnabledCount === 0}
                  onClick={handleAutoFetchRss}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>{autoFetching ? "Đang tìm bài mới..." : `Nạp tự động (${autoEnabledCount})`}</span>
                </button>
              </div>
            </div>

            <p style={{ fontSize: "0.85rem", color: "var(--color-text-muted)", margin: "0 0 14px" }}>
              Tự động tách đoạn ngắn <strong>~150 từ (130–170 từ)</strong> để bạn dễ dịch mỗi ngày. Bật <strong>Nạp tự động</strong> cho các nguồn yêu thích để tìm bài mới chỉ với 1 bấm, hoặc xóa nguồn không phù hợp.
            </p>

            <AnimatePresence initial={false}>
              {showAddRss && (
                <motion.div
                  id="add-rss-panel"
                  key="add-rss-panel"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                  animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                  transition={disclosureTransition}
                  style={{ overflow: "hidden" }}
                >
                  <form
                    onSubmit={handleAddRssSource}
                    style={{
                      padding: 14,
                      marginBottom: 14,
                      borderRadius: "var(--radius-md)",
                      border: "1px solid var(--color-primary-border)",
                      background: "var(--color-surface-amber)",
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: "0.9rem", marginBottom: 10 }}>Thêm nguồn RSS mới</div>
                    <div className="form-field">
                      <label htmlFor="rss-name" className="form-label">Tên nguồn *</label>
                      <input
                        id="rss-name"
                        className="form-input"
                        required
                        placeholder="Ví dụ: Spiderum / Podcast..."
                        value={newRssName}
                        onChange={(e) => setNewRssName(e.target.value)}
                      />
                    </div>
                    <div className="form-field">
                      <label htmlFor="rss-url" className="form-label">Đường dẫn RSS (XML URL) *</label>
                      <input
                        id="rss-url"
                        className="form-input"
                        required
                        placeholder="https://.../rss"
                        value={newRssUrl}
                        onChange={(e) => setNewRssUrl(e.target.value)}
                      />
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <div className="form-field">
                        <label htmlFor="rss-cat" className="form-label">Phong cách</label>
                        <input
                          id="rss-cat"
                          className="form-input"
                          value={newRssCategory}
                          onChange={(e) => setNewRssCategory(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor="rss-desc" className="form-label">Mô tả ngắn</label>
                        <input
                          id="rss-desc"
                          className="form-input"
                          placeholder="Văn phong gần gũi..."
                          value={newRssDesc}
                          onChange={(e) => setNewRssDesc(e.target.value)}
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="submit" className="btn btn-primary" style={{ padding: "6px 14px", fontSize: "0.84rem" }}>
                        Lưu nguồn
                      </button>
                      <button type="button" className="btn btn-outline" style={{ padding: "6px 12px", fontSize: "0.84rem" }} onClick={() => setShowAddRss(false)}>
                        Đóng
                      </button>
                    </div>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            {rssPresets.length > 0 && (
              <div style={{ marginBottom: 12 }}>
                <Chips
                  mode="single"
                  size="sm"
                  items={rssCategoryItems}
                  value={activeRssCategory}
                  onChange={(next) => setRssCategoryFilter(next ?? "all")}
                  ariaLabel="Chọn nhóm nguồn RSS"
                />
              </div>
            )}

            <div style={{ display: "grid", gap: 10 }}>
              {filteredRssPresets.map((preset) => (
                <div
                  key={preset.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "11px 13px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--color-border)",
                    background: "var(--color-surface-warm)",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ flex: 1, minWidth: 200 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 700, fontSize: "0.92rem" }}>{preset.name}</span>
                      <span
                        className={`badge ${preset.category.includes("Giao tiếp") ? "badge-orange" : "badge-neutral"}`}
                        style={{ fontSize: "0.72rem" }}
                      >
                        {preset.category}
                      </span>
                    </div>
                    <div style={{ fontSize: "0.81rem", color: "var(--color-text-muted)", marginTop: 2 }}>
                      {preset.description}
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        fontSize: "0.8rem",
                        fontWeight: 600,
                        cursor: "pointer",
                        color: preset.auto_fetch ? "var(--color-primary-hover)" : "var(--color-text-muted)",
                      }}
                      title="Chọn nguồn này khi bấm Nạp tự động"
                    >
                      <input
                        type="checkbox"
                        checked={preset.auto_fetch}
                        onChange={() => handleToggleAuto(preset)}
                        style={{ accentColor: "var(--color-primary)" }}
                      />
                      <span>Tự động</span>
                    </label>

                    <button
                      type="button"
                      className="btn btn-amber"
                      style={{ padding: "6px 10px", fontSize: "0.81rem", whiteSpace: "nowrap" }}
                      disabled={loadingRssId === preset.id}
                      onClick={() => handleFetchRss(preset)}
                    >
                      {loadingRssId === preset.id ? "Đang tải..." : "Tải 1 bài"}
                    </button>

                    <button
                      type="button"
                      className="btn btn-danger-outline"
                      style={{ padding: "6px 8px" }}
                      aria-label={`Xóa nguồn ${preset.name}`}
                      onClick={() => handleDeleteSource(preset)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Manual Text / YouTube Transcript */}
          <section className="card" style={{ padding: 22 }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 10,
                marginBottom: showManualForm ? 6 : 0,
              }}
            >
              <h2 style={{ fontSize: "1.1rem", margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <FilePlus2 size={19} color="var(--color-primary)" aria-hidden="true" />
                <span>Dán văn bản hoặc Transcript Podcast/YouTube</span>
              </h2>
              <button
                type="button"
                className="btn btn-outline"
                style={{ padding: "5px 10px", fontSize: "0.8rem", flexShrink: 0 }}
                aria-expanded={showManualForm}
                aria-controls="manual-ingest-panel"
                onClick={() => setShowManualForm((v) => !v)}
              >
                <span>{showManualForm ? "Thu gọn" : "Nhập bài thủ công"}</span>
                <motion.span
                  aria-hidden="true"
                  animate={reduced ? undefined : { rotate: showManualForm ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                  style={{ display: "inline-flex" }}
                >
                  <ChevronDown size={15} />
                </motion.span>
              </button>
            </div>

            <AnimatePresence initial={false}>
              {showManualForm && (
                <motion.div
                  id="manual-ingest-panel"
                  key="manual-ingest-panel"
                  initial={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                  animate={reduced ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0, y: -6 }}
                  transition={disclosureTransition}
                  style={{ overflow: "hidden" }}
                >
                  <p style={{ fontSize: "0.86rem", color: "var(--color-text-muted)", margin: "0 0 14px" }}>
                    Nếu bài viết dài hơn 200 từ, hệ thống tự tách theo ranh giới câu thành các đoạn ngắn <strong>~150 từ (130–170 từ)</strong> để bạn luyện dịch nhẹ nhàng.
                  </p>

                  <form onSubmit={handleIngestText}>
                    <div className="form-field">
                      <label htmlFor="manual-title" className="form-label">Tiêu đề bài học *</label>
                      <input
                        id="manual-title"
                        className="form-input"
                        required
                        placeholder="Ví dụ: Cuộc trò chuyện về thói quen buổi sáng..."
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      <div className="form-field">
                        <label htmlFor="manual-author" className="form-label">Tác giả</label>
                        <input
                          id="manual-author"
                          className="form-input"
                          value={author}
                          onChange={(e) => setAuthor(e.target.value)}
                        />
                      </div>
                      <div className="form-field">
                        <label htmlFor="manual-url" className="form-label">URL nguồn (tùy chọn)</label>
                        <input
                          id="manual-url"
                          className="form-input"
                          placeholder="https://..."
                          value={sourceUrl}
                          onChange={(e) => setSourceUrl(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-field">
                      <label htmlFor="manual-text" className="form-label">Nội dung tiếng Việt *</label>
                      <textarea
                        id="manual-text"
                        className="translation-textarea"
                        style={{ minHeight: 160 }}
                        required
                        placeholder="Dán đoạn văn bản tiếng Việt hoặc bản gỡ băng podcast vào đây..."
                        value={rawText}
                        onChange={(e) => setRawText(e.target.value)}
                      />
                    </div>

                    <button type="submit" className="btn btn-primary" disabled={submittingText}>
                      {submittingText ? "Đang tách từ & sinh gợi ý..." : "Tạo bài luyện dịch (~150 từ)"}
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* Native <dialog> Confirmation (Modern Web Guidance) */}
        <dialog ref={deleteDialogRef} aria-labelledby="delete-lesson-title">
          <h2 id="delete-lesson-title" style={{ margin: "0 0 8px", fontSize: "1.15rem" }}>
            Xóa bài học này?
          </h2>
          <p style={{ margin: "0 0 18px", color: "var(--color-text-muted)", fontSize: "0.94rem" }}>
            Bài viết <strong>{pendingDeleteLesson?.title}</strong> cùng các bản nháp và thẻ lỗi liên quan sẽ bị xóa khỏi cơ sở dữ liệu cục bộ.
          </p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
            <button
              type="button"
              className="btn btn-outline"
              autoFocus
              onClick={() => deleteDialogRef.current?.close()}
            >
              Hủy
            </button>
            <button type="button" className="btn btn-danger-outline" onClick={confirmDelete}>
              Xóa bài học
            </button>
          </div>
        </dialog>
      </div>
    </MotionConfig>
  );
}
