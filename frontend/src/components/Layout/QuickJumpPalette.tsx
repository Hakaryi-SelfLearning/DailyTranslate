import { useEffect, useMemo, useRef, useState } from "react";
import type { Lesson } from "../../types";
import { NAV_GROUPS, type NavTab } from "./Navbar";

interface QuickJumpPaletteProps {
  open: boolean;
  onClose: () => void;
  lessons: Lesson[];
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onSelectLesson: (id: number) => void;
}

export function QuickJumpPalette({
  open,
  onClose,
  lessons,
  activeTab,
  onSelectTab,
  onSelectLesson,
}: QuickJumpPaletteProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  const q = query.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (it) =>
          !q ||
          it.label.toLowerCase().includes(q) ||
          (it.description || "").toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [q]);

  const filteredLessons = useMemo(() => {
    if (!lessons.length) return [];
    const list = q
      ? lessons.filter(
          (l) =>
            l.title.toLowerCase().includes(q) ||
            (l.topic_domain || "").toLowerCase().includes(q) ||
            (l.source_name || "").toLowerCase().includes(q)
        )
      : lessons;
    return list.slice(0, 6);
  }, [lessons, q]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tìm nhanh trang hoặc bài học"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/50 backdrop-blur-sm"
    >
      <div className="w-full max-w-xl rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl overflow-hidden flex flex-col max-h-[72vh]">
        {/* Search Header */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-light-outline-variant/80 dark:border-dark-outline-variant/80">
          <span
            className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary shrink-0"
            aria-hidden="true"
          >
            search
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm nhanh trang luyện tập hoặc bài học..."
            className="flex-1 bg-transparent border-none outline-none font-body text-body-md text-light-on-surface dark:text-dark-on-surface placeholder:text-light-on-surface-variant/70 dark:placeholder:text-dark-on-surface-variant/70"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div className="overflow-y-auto p-3 flex flex-col gap-4">
          {filteredGroups.map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              <p className="px-2.5 text-[11px] font-semibold tracking-wider text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80">
                {group.title}
              </p>
              {group.items.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(item.id);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left transition-colors ${
                      isActive
                        ? "bg-light-primary/12 dark:bg-dark-primary/18 text-light-primary dark:text-dark-primary"
                        : "hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface"
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span
                        className="material-symbols-outlined text-[20px] shrink-0"
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-label text-label-lg leading-tight truncate">
                          {item.label}
                        </span>
                        {item.description && (
                          <span className="block text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                            {item.description}
                          </span>
                        )}
                      </span>
                    </span>
                    {isActive && (
                      <span className="px-2 py-0.5 rounded-full bg-light-primary/15 dark:bg-dark-primary/20 font-label text-[11px] shrink-0">
                        Đang mở
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          {filteredLessons.length > 0 && (
            <div className="flex flex-col gap-1 pt-2 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
              <p className="px-2.5 text-[11px] font-semibold tracking-wider text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80">
                BÀI HỌC GẦN ĐÂY
              </p>
              {filteredLessons.map((lesson) => (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => {
                    onSelectLesson(lesson.id);
                    onSelectTab("workspace");
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl text-left hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface transition-colors"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span
                      className="material-symbols-outlined text-[18px] text-light-secondary dark:text-dark-secondary shrink-0"
                      aria-hidden="true"
                    >
                      article
                    </span>
                    <span className="font-body text-body-md truncate">
                      {lesson.title}
                    </span>
                  </span>
                  <span className="font-mono text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums shrink-0">
                    {lesson.word_count} từ
                  </span>
                </button>
              ))}
            </div>
          )}

          {filteredGroups.length === 0 && filteredLessons.length === 0 && (
            <p className="py-8 text-center font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Không tìm thấy trang hoặc bài học phù hợp với “{query}”.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
