import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, FileText, RefreshCw, Sparkles, Trash2, X } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { resolveApiUrl } from "../api/client";
import type { Lesson } from "../types";

export interface BookTheme {
  name: string;
  cover: string;
  coverDark: string;
  spine: string;
  accent: string;
  badgeText: string;
}

const BOOK_THEMES: BookTheme[] = [
  {
    name: "terracotta",
    cover: "linear-gradient(145deg, #F97316 0%, #EA580C 55%, #C2410C 100%)",
    coverDark: "#9A3412",
    spine: "#C2410C",
    accent: "#FEF3C7",
    badgeText: "#7C2D12",
  },
  {
    name: "amber",
    cover: "linear-gradient(145deg, #F59E0B 0%, #D97706 55%, #B45309 100%)",
    coverDark: "#92400E",
    spine: "#B45309",
    accent: "#FEF9C3",
    badgeText: "#78350F",
  },
  {
    name: "forest",
    cover: "linear-gradient(145deg, #22C55E 0%, #15803D 58%, #166534 100%)",
    coverDark: "#14532D",
    spine: "#166534",
    accent: "#DCFCE7",
    badgeText: "#14532D",
  },
  {
    name: "teal",
    cover: "linear-gradient(145deg, #14B8A6 0%, #0F766E 58%, #115E59 100%)",
    coverDark: "#134E4A",
    spine: "#115E59",
    accent: "#CCFBF1",
    badgeText: "#134E4A",
  },
  {
    name: "indigo",
    cover: "linear-gradient(145deg, #6366F1 0%, #4338CA 58%, #3730A3 100%)",
    coverDark: "#312E81",
    spine: "#3730A3",
    accent: "#E0E7FF",
    badgeText: "#312E81",
  },
  {
    name: "berry",
    cover: "linear-gradient(145deg, #F43F5E 0%, #BE123C 58%, #9F1239 100%)",
    coverDark: "#881337",
    spine: "#9F1239",
    accent: "#FFE4E6",
    badgeText: "#881337",
  },
  {
    name: "plum",
    cover: "linear-gradient(145deg, #A855F7 0%, #7E22CE 58%, #6B21A8 100%)",
    coverDark: "#581C87",
    spine: "#6B21A8",
    accent: "#F3E8FF",
    badgeText: "#581C87",
  },
  {
    name: "cobalt",
    cover: "linear-gradient(145deg, #3B82F6 0%, #1D4ED8 58%, #1E40AF 100%)",
    coverDark: "#1E3A8A",
    spine: "#1E40AF",
    accent: "#DBEAFE",
    badgeText: "#1E3A8A",
  },
];

function getBookTheme(lessonId: number): BookTheme {
  return BOOK_THEMES[Math.abs(lessonId) % BOOK_THEMES.length];
}

function getStatusLabel(status: Lesson["status"]) {
  if (status === "completed") return "Đã hoàn thành 2 bước";
  if (status === "drafting") return "Đang sửa Lượt 1";
  return "Mới";
}

interface LessonBookshelfProps {
  lessons: Lesson[];
  onOpenLesson: (id: number) => void;
  onRequestDelete: (lesson: Lesson) => void;
  onRegenerateCover?: (lesson: Lesson) => Promise<void>;
}

export function LessonBookshelf({
  lessons,
  onOpenLesson,
  onRequestDelete,
  onRegenerateCover,
}: LessonBookshelfProps) {
  const [openedBook, setOpenedBook] = useState<Lesson | null>(null);
  const [regeneratingCoverId, setRegeneratingCoverId] = useState<number | null>(null);

  useEffect(() => {
    if (!openedBook) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenedBook(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openedBook]);

  // Split lessons into shelves of 5 books each (10 books = 2 even rows)
  const shelves: Lesson[][] = [];
  for (let i = 0; i < lessons.length; i += 5) {
    shelves.push(lessons.slice(i, i + 5));
  }

  const openedTheme = openedBook ? getBookTheme(openedBook.id) : null;

  return (
    <MotionConfig reducedMotion="user">
      <div className="bookshelf-wrapper">
        {shelves.map((shelfLessons, shelfIdx) => (
          <div key={shelfIdx} className="bookshelf-row">
            <div className="bookshelf-books">
              {shelfLessons.map((lesson, idx) => {
                const theme = getBookTheme(lesson.id);
                // Slight natural height variation so books look organic on the shelf
                const heightOffset = (lesson.id % 3) * 8;
                return (
                  <motion.div
                    key={lesson.id}
                    className="book-slot"
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: idx * 0.04 }}
                  >
                    <motion.button
                      type="button"
                      className="book-3d"
                      style={{
                        minHeight: `${218 + heightOffset}px`,
                      }}
                      whileHover={{
                        y: -10,
                        rotateY: -12,
                        scale: 1.025,
                      }}
                      whileTap={{ scale: 0.98 }}
                      transition={{ type: "spring", stiffness: 220, damping: 24 }}
                      onClick={() => setOpenedBook(lesson)}
                      aria-label={`Mở xem sách bài học ${lesson.title}`}
                    >
                      {/* 3D Spine on left */}
                      <span
                        className="book-3d-spine"
                        style={{ background: theme.spine }}
                        aria-hidden="true"
                      />
                      {/* 3D Page block on right */}
                      <span className="book-3d-pages" aria-hidden="true" />
                      {/* Front Cover */}
                      <span className="book-3d-cover" style={{ background: theme.cover }}>
                        {lesson.cover_url && (
                          <>
                            <img
                              src={resolveApiUrl(lesson.cover_url) ?? undefined}
                              alt=""
                              className="book-3d-cover-img"
                              loading="lazy"
                            />
                            <span className="book-3d-scrim" aria-hidden="true" />
                          </>
                        )}
                        <span className="book-3d-top-row">
                          <span
                            className="book-3d-status"
                            style={{
                              background: theme.accent,
                              color: theme.badgeText,
                            }}
                          >
                            {getStatusLabel(lesson.status)}
                          </span>
                          {lesson.part_number != null && (
                            <span className="book-3d-part-badge">
                              Phần {lesson.part_number}
                            </span>
                          )}
                        </span>

                        <span className="book-3d-title">{lesson.title}</span>

                        <span className="book-3d-footer">
                          <span className="book-3d-source">{lesson.source_name}</span>
                          <span className="book-3d-words">{lesson.word_count} từ</span>
                        </span>

                        <span className="book-3d-foil-band" aria-hidden="true" />
                      </span>
                    </motion.button>

                    <button
                      type="button"
                      className="book-delete-btn"
                      aria-label={`Xóa bài ${lesson.title}`}
                      title="Xóa bài học"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRequestDelete(lesson);
                      }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </motion.div>
                );
              })}
            </div>
            <div className="bookshelf-plank" aria-hidden="true" />
          </div>
        ))}
      </div>

      {/* Animated 3D Open-Book Modal (Portal to body so fixed centers in viewport) */}
      {typeof document !== "undefined" &&
        createPortal(
          <AnimatePresence>
            {openedBook && openedTheme && (
              <motion.div
                className="book-modal-backdrop"
                style={{ background: "var(--color-backdrop)" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: { duration: 0.36, ease: "easeOut" } }}
                exit={{ opacity: 0, transition: { duration: 0.36, ease: "easeInOut" } }}
                onClick={() => setOpenedBook(null)}
              >
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="open-book-title"
                  className="open-book-stage"
                  initial={{ opacity: 0, scale: 0.9, y: 20 }}
                  animate={{
                    opacity: 1,
                    scale: 1,
                    y: 0,
                    transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] },
                  }}
                  exit={{
                    opacity: 0,
                    scale: 0.93,
                    y: 14,
                    transition: { duration: 0.42, ease: [0.4, 0, 0.2, 1] },
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Animated swinging front cover that flips open and gently closes */}
                  <motion.div
                    className="open-book-flip-cover"
                    style={{ background: openedTheme.cover }}
                    initial={{ rotateY: 0, opacity: 1 }}
                    animate={{
                      rotateY: -165,
                      opacity: 0,
                      transition: { duration: 0.95, ease: [0.22, 1, 0.36, 1] },
                    }}
                    exit={{
                      rotateY: 0,
                      opacity: 0.92,
                      transition: { duration: 0.45, ease: [0.4, 0, 0.2, 1] },
                    }}
                    aria-hidden="true"
                  >
                    <div className="open-book-flip-label">{openedBook.title}</div>
                  </motion.div>

                  <div className="open-book-spread" style={{ borderColor: openedTheme.coverDark }}>
                    <button
                      type="button"
                      className="open-book-close"
                      onClick={() => setOpenedBook(null)}
                      aria-label="Đóng sách"
                      autoFocus
                    >
                      <X size={18} aria-hidden="true" />
                    </button>

                    {/* Left Page: Book Metadata & Stats */}
                    <div className="open-book-page open-book-page-left">
                      <div
                        className="open-book-ribbon"
                        style={{ background: openedTheme.cover }}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        <span>{openedBook.source_name}</span>
                      </div>

                      <h3 id="open-book-title" className="open-book-heading">
                        {openedBook.title}
                      </h3>

                      <div className="open-book-meta-list">
                        <div>
                          <strong style={{ color: "var(--color-text)" }}>Trạng thái:</strong>{" "}
                          {getStatusLabel(openedBook.status)}
                        </div>
                        <div>
                          <strong style={{ color: "var(--color-text)" }}>Độ dài:</strong>{" "}
                          {openedBook.word_count} từ
                        </div>
                        <div>
                          <strong style={{ color: "var(--color-text)" }}>Tác giả / Kênh:</strong>{" "}
                          {openedBook.author || "Sưu tầm cá nhân"}
                        </div>
                        <div>
                          <strong style={{ color: "var(--color-text)" }}>Gợi ý học tập:</strong>{" "}
                          {openedBook.vocab_hints.length} từ vựng •{" "}
                          {openedBook.grammar_hints.length} cấu trúc
                        </div>
                        <div>
                          <strong style={{ color: "var(--color-text)" }}>Lượt đã dịch:</strong>{" "}
                          {openedBook.attempts.length} lượt
                        </div>
                      </div>

                      <div className="open-book-actions">
                        <button
                          type="button"
                          className="btn-neon-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm shadow-sm transition-transform hover:-translate-y-0.5"
                          onClick={() => {
                            const id = openedBook.id;
                            setOpenedBook(null);
                            onOpenLesson(id);
                          }}
                        >
                          <BookOpen size={16} aria-hidden="true" />
                          <span>Mở bài học để luyện dịch</span>
                        </button>

                        <button
                          type="button"
                          className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-error/30 dark:border-dark-error/40 text-light-error dark:text-dark-error font-label text-label-sm hover:bg-light-error-container dark:hover:bg-dark-error-container transition-colors"
                          onClick={() => {
                            const target = openedBook;
                            setOpenedBook(null);
                            onRequestDelete(target);
                          }}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          <span>Xóa bài</span>
                        </button>

                        {onRegenerateCover && (
                          <button
                            type="button"
                            disabled={regeneratingCoverId === openedBook.id}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container dark:hover:bg-dark-surface-container transition-colors disabled:opacity-50"
                            onClick={async () => {
                              const target = openedBook;
                              setRegeneratingCoverId(target.id);
                              try {
                                await onRegenerateCover(target);
                              } finally {
                                setRegeneratingCoverId(null);
                              }
                            }}
                          >
                            <RefreshCw
                              size={14}
                              className={regeneratingCoverId === openedBook.id ? "animate-spin" : ""}
                              aria-hidden="true"
                            />
                            <span>
                              {regeneratingCoverId === openedBook.id
                                ? "Đang vẽ bìa..."
                                : openedBook.cover_url
                                  ? "Đổi ảnh bìa"
                                  : "Tạo ảnh bìa AI"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Book Center Gutter */}
                    <div className="open-book-gutter" aria-hidden="true" />

                    {/* Right Page: Lesson Content Preview */}
                    <div className="open-book-page open-book-page-right">
                      <div className="open-book-content-header">
                        <FileText size={16} aria-hidden="true" />
                        <span>Nội dung bài học (Tiếng Việt)</span>
                      </div>
                      <div className="open-book-content-body">{openedBook.raw_text}</div>
                    </div>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </MotionConfig>
  );
}
