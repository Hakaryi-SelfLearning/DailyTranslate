import { useMemo, useState } from "react";
import { api } from "../api/client";
import type { MqmError } from "../types";

interface MicroReflectionCardProps {
  lessonId: number;
  attemptId?: number | null;
  errors: MqmError[];
  onSaved?: (msg: string) => void;
}

const DEFAULT_TAGS = [
  "Chọn từ / Collocation tự nhiên hơn",
  "Cấu trúc câu & trật tự từ",
  "Giới từ & mạo từ (a/an/the)",
  "Nhất quán thì động từ",
];

export function MicroReflectionCard({
  lessonId,
  attemptId,
  errors,
  onSaved,
}: MicroReflectionCardProps) {
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const chipOptions = useMemo(() => {
    const fromErrors = errors
      .map((e) => (e.span_error || "").trim())
      .filter((s) => s.length > 0 && s.length <= 60);
    const combined = [...new Set([...fromErrors.slice(0, 3), ...DEFAULT_TAGS])];
    return combined.slice(0, 5);
  }, [errors]);

  const toggleTag = (tag: string) => {
    setSaved(false);
    setSelectedTags((prev) =>
      prev.includes(tag)
        ? prev.filter((t) => t !== tag)
        : prev.length >= 2
          ? [...prev.slice(1), tag]
          : [...prev, tag]
    );
  };

  const handleSave = async () => {
    if (!selectedTags.length && !note.trim()) return;
    setSaving(true);
    setErrMsg(null);
    try {
      await api.createReflection(lessonId, {
        attempt_id: attemptId ?? null,
        selected_errors: selectedTags,
        note: note.trim(),
      });
      setSaved(true);
      setNote("");
      onSaved?.("Đã lưu suy ngẫm cuối bài vào Nhật ký học tập!");
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : "Không thể lưu ghi chú lúc này.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg bg-light-surface-container-low/70 dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-label text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
          <span
            className="material-symbols-outlined text-title-md text-light-secondary dark:text-dark-secondary"
            aria-hidden="true"
          >
            psychology
          </span>
          <span>Suy ngẫm nhanh (30 giây · Tùy chọn)</span>
        </div>
        {saved && (
          <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary dark:text-dark-primary">
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              check_circle
            </span>
            Đã lưu
          </span>
        )}
      </div>

      <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
        Chọn 1–2 điểm đáng nhớ nhất trong bài này hoặc ghi 1 câu tự rút kinh nghiệm để nhớ lâu hơn:
      </p>

      <div className="flex flex-wrap gap-1.5">
        {chipOptions.map((chip) => {
          const active = selectedTags.includes(chip);
          return (
            <button
              key={chip}
              type="button"
              onClick={() => toggleTag(chip)}
              className={`px-2.5 py-1 rounded-full font-label text-label-sm border transition-colors ${
                active
                  ? "bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary border-transparent"
                  : "bg-light-surface-container-lowest dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant hover:border-light-primary/50"
              }`}
            >
              {chip}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setSaved(false);
          }}
          placeholder="Ví dụ: Lần sau nhớ dùng 'carve out time' thay vì 'make time for'..."
          className="flex-1 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
        />
        <button
          type="button"
          disabled={saving || (!selectedTags.length && !note.trim())}
          onClick={handleSave}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm disabled:opacity-45 shrink-0"
        >
          <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
            bookmark_add
          </span>
          <span>{saving ? "Đang lưu..." : "Lưu suy ngẫm"}</span>
        </button>
      </div>

      {errMsg && (
        <p className="font-label text-label-sm text-light-error dark:text-dark-error">{errMsg}</p>
      )}
    </div>
  );
}
