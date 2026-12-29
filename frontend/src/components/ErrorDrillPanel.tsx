import { useState } from "react";
import { api } from "../api/client";
import type { DrillGradeResponse, DrillItem, ErrorPattern } from "../types";

interface ErrorDrillPanelProps {
  patterns: ErrorPattern[];
  onCompleted?: () => void;
}

export function ErrorDrillPanel({ patterns, onCompleted }: ErrorDrillPanelProps) {
  const [items, setItems] = useState<DrillItem[]>([]);
  const [focusPatterns, setFocusPatterns] = useState<string[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [showHints, setShowHints] = useState<Record<number, boolean>>({});
  const [selectedPatternId, setSelectedPatternId] = useState<string>("all");
  const [generating, setGenerating] = useState(false);
  const [grading, setGrading] = useState(false);
  const [gradeResult, setGradeResult] = useState<DrillGradeResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    setErrorMsg(null);
    setGradeResult(null);
    try {
      const res = await api.generateDrill({
        pattern_ids: selectedPatternId === "all" ? undefined : [selectedPatternId],
        count: 4,
      });
      setItems(res.items);
      setFocusPatterns(res.focus_patterns);
      setAnswers({});
      setShowHints({});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể sinh bài tập Drill lúc này.");
    } finally {
      setGenerating(false);
    }
  };

  const handleGrade = async () => {
    if (!items.length) return;
    setGrading(true);
    setErrorMsg(null);
    try {
      const payload = items.map((it) => ({
        vi_sentence: it.vi_sentence,
        user_translation: (answers[it.id] || "").trim(),
        target_pattern: it.target_pattern,
      }));
      const res = await api.gradeDrill(payload);
      setGradeResult(res);
      onCompleted?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể chấm bài Drill lúc này.");
    } finally {
      setGrading(false);
    }
  };

  const answeredCount = items.filter((it) => Boolean((answers[it.id] || "").trim())).length;

  return (
    <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md sm:p-gutter-lg flex flex-col gap-gutter-md">
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
        <div className="flex flex-col gap-0.5">
          <h3 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
            <span
              className="material-symbols-outlined text-title-lg text-light-secondary dark:text-dark-secondary"
              aria-hidden="true"
            >
              fitness_center
            </span>
            <span>Luyện vá lỗi ngay (3–5 câu ngắn)</span>
          </h3>
          <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Tạo nhanh bài tập dịch ngắn tập trung đúng vào nhóm lỗi bạn hay lặp lại nhất.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {patterns.length > 0 && (
            <select
              value={selectedPatternId}
              onChange={(e) => setSelectedPatternId(e.target.value)}
              aria-label="Chọn nhóm lỗi cần luyện"
              className="rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
            >
              <option value="all">Tất cả nhóm lỗi top</option>
              {patterns.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title_vi}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm shadow-sm disabled:opacity-50"
          >
            <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
              {generating ? "hourglass_top" : "bolt"}
            </span>
            <span>
              {generating
                ? "Đang tạo câu..."
                : items.length
                  ? "Tạo bộ 4 câu mới"
                  : "Luyện vá lỗi ngay (4 câu)"}
            </span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <p className="font-label text-label-sm text-light-error dark:text-dark-error">{errorMsg}</p>
      )}

      {items.length > 0 && (
        <div className="flex flex-col gap-gutter-sm">
          {focusPatterns.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 font-label text-label-sm">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Trọng tâm:
              </span>
              {focusPatterns.map((fp) => (
                <span
                  key={fp}
                  className="px-2.5 py-0.5 rounded-full bg-light-secondary/15 dark:bg-dark-secondary/20 text-light-secondary dark:text-dark-secondary"
                >
                  {fp}
                </span>
              ))}
            </div>
          )}

          {items.map((item, idx) => {
            const res = gradeResult?.results?.[idx];
            const hintOpen = Boolean(showHints[item.id]);
            return (
              <div
                key={item.id}
                className="rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-sm font-semibold text-light-primary dark:text-dark-primary">
                    Câu {idx + 1} · {item.target_pattern}
                  </span>
                  {item.hint_vi && (
                    <button
                      type="button"
                      onClick={() =>
                        setShowHints((prev) => ({ ...prev, [item.id]: !prev[item.id] }))
                      }
                      className="font-label text-label-sm text-light-secondary dark:text-dark-secondary hover:underline"
                    >
                      {hintOpen ? "Ẩn gợi ý" : "Xem gợi ý nhẹ"}
                    </button>
                  )}
                </div>

                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                  {item.vi_sentence}
                </p>

                {hintOpen && (
                  <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant italic bg-light-surface-container-low dark:bg-dark-surface-container-high px-3 py-1.5 rounded-md">
                    💡 {item.hint_vi}
                  </p>
                )}

                <input
                  type="text"
                  value={answers[item.id] || ""}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [item.id]: e.target.value }))
                  }
                  placeholder="Nhập bản dịch tiếng Anh cho câu này..."
                  className="w-full rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />

                {res && (
                  <div
                    className={`rounded-md p-3 border text-body-md flex flex-col gap-1 ${
                      res.passed
                        ? "bg-emerald-500/10 border-emerald-500/30"
                        : "bg-amber-500/10 border-amber-500/30"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-label text-label-sm">
                      <span
                        className={
                          res.passed
                            ? "text-emerald-700 dark:text-emerald-300 font-semibold"
                            : "text-amber-700 dark:text-amber-300 font-semibold"
                        }
                      >
                        {res.passed ? "✓ Đạt" : "↻ Cần sửa lại"} · {res.score}/100
                      </span>
                    </div>
                    <p className="font-body text-label-sm text-light-on-surface dark:text-dark-on-surface">
                      <strong>Gợi ý bản chuẩn:</strong> {res.better_version}
                    </p>
                    <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {res.feedback_vi}
                    </p>
                  </div>
                )}
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            {gradeResult ? (
              <p className="font-label text-label-lg text-light-primary dark:text-dark-primary">
                Tổng điểm Drill: {gradeResult.overall_score}/100 —{" "}
                <span className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                  {gradeResult.summary_vi}
                </span>
              </p>
            ) : (
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Đã điền {answeredCount}/{items.length} câu
              </span>
            )}
            <button
              type="button"
              disabled={grading || answeredCount === 0}
              onClick={handleGrade}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-light-secondary dark:bg-dark-secondary text-light-on-secondary dark:text-dark-on-secondary font-label text-label-lg disabled:opacity-45"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {grading ? "hourglass_top" : "grading"}
              </span>
              <span>{grading ? "Đang chấm..." : "Chấm bài Drill"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
