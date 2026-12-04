import { useEffect, useRef, useState } from "react";
import { BookOpen, FilePlus2, Plus, Rss, Sparkles, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { LibraryCat } from "../components/CartoonCats";
import type { Lesson, RssPreset } from "../types";

interface LibraryPageProps {
  lessons: Lesson[];
  onRefreshLessons: () => Promise<void>;
  onOpenLesson: (id: number) => void;
}

export function LibraryPage({ lessons, onRefreshLessons, onOpenLesson }: LibraryPageProps) {
  const [rssPresets, setRssPresets] = useState<RssPreset[]>([]);
  const [loadingRssId, setLoadingRssId] = useState<number | null>(null);
  const [autoFetching, setAutoFetching] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add RSS source form
  const [showAddRss, setShowAddRss] = useState(false);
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

  // Pagination for saved lessons
  const PAGE_SIZE = 5;
  const [currentPage, setCurrentPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(lessons.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedLessons = lessons.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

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

  return (
    <div style={{ display: "grid", gap: 20 }}>
      <section className="card" style={{ padding: "14px 20px", display: "flex", alignItems: "center", gap: 14, background: "linear-gradient(135deg, #FFF7ED 0%, #FEF3C7 100%)", borderColor: "var(--color-primary-border)" }}>
        <LibraryCat />
        <div>
          <h1 style={{ fontSize: "1.15rem", margin: "0 0 2px" }}>Kho Bài Học & Nguồn Đời Sống</h1>
          <p style={{ margin: 0, fontSize: "0.86rem", color: "var(--color-text-muted)" }}>
            Mèo Cam đã sẵn sàng giúp bạn nạp bài ~150 từ mỗi ngày để giữ chuỗi streak thật nhẹ nhàng!
          </p>
        </div>
      </section>

      {statusMsg && (
        <div className="card" style={{ padding: "12px 16px", background: "var(--color-success-soft)", color: "var(--color-success)", fontWeight: 600 }}>
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="card" style={{ padding: "12px 16px", background: "var(--color-danger-soft)", color: "var(--color-danger)", fontWeight: 600 }}>
          {errorMsg}
        </div>
      )}

      {/* Top Row: RSS Management + Manual Paste */}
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

          {showAddRss && (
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
          )}

          <div style={{ display: "grid", gap: 10 }}>
            {rssPresets.map((preset) => (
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
          <h2 style={{ fontSize: "1.1rem", margin: "0 0 6px", display: "flex", alignItems: "center", gap: 8 }}>
            <FilePlus2 size={19} color="var(--color-primary)" aria-hidden="true" />
            <span>Dán văn bản hoặc Transcript Podcast/YouTube</span>
          </h2>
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
        </section>
      </div>

      {/* Saved Lessons List */}
      <section className="card" style={{ padding: 22 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <h2 style={{ fontSize: "1.1rem", margin: 0 }}>Danh sách bài học đã lưu ({lessons.length})</h2>
          {totalPages > 1 && (
            <span style={{ fontSize: "0.84rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
              Trang {safePage} / {totalPages}
            </span>
          )}
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          {paginatedLessons.map((lesson) => (
            <div
              key={lesson.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
                padding: "12px 16px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--color-border)",
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: "0.98rem" }}>{lesson.title}</div>
                <div style={{ fontSize: "0.84rem", color: "var(--color-text-muted)", marginTop: 3 }}>
                  {lesson.source_name} • {lesson.word_count} từ thực •{" "}
                  <span
                    className={`badge ${
                      lesson.status === "completed"
                        ? "badge-success"
                        : lesson.status === "drafting"
                        ? "badge-yellow"
                        : "badge-neutral"
                    }`}
                  >
                    {lesson.status === "completed"
                      ? "Đã hoàn thành D2R"
                      : lesson.status === "drafting"
                      ? "Đang sửa Lượt 1"
                      : "Mới"}
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ padding: "7px 14px", fontSize: "0.86rem" }}
                  onClick={() => onOpenLesson(lesson.id)}
                >
                  <BookOpen size={15} aria-hidden="true" />
                  <span>Mở luyện dịch</span>
                </button>
                <button
                  type="button"
                  className="btn btn-danger-outline"
                  style={{ padding: "7px 10px" }}
                  aria-label={`Xóa bài ${lesson.title}`}
                  onClick={() => openDeleteConfirm(lesson)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>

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
  );
}
