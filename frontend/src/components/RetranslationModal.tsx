import { useMemo, useState } from "react";
import { api } from "../api/client";
import type { RetranslationItem, RetranslationSubmitResponse } from "../types";
import { computeWordDiff } from "../utils/wordDiff";

interface RetranslationModalProps {
  items: RetranslationItem[];
  onClose: () => void;
  onUpdated: () => Promise<void>;
}

const STAGE_LABEL: Record<number, string> = {
  0: "Mốc 3 ngày",
  1: "Mốc 7 ngày",
  2: "Mốc 21 ngày",
};

export function RetranslationModal({
  items,
  onClose,
  onUpdated,
}: RetranslationModalProps) {
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<RetranslationSubmitResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentItem = items[index] ?? null;

  const diffTokens = useMemo(() => {
    if (!result) return [];
    return computeWordDiff(result.original_translation || "", result.new_translation || "");
  }, [result]);

  if (!currentItem) {
    return null;
  }

  const handleSubmit = async () => {
    if (!draft.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await api.submitRetranslation(currentItem.id, draft.trim());
      setResult(res);
      await onUpdated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể chấm bài dịch lại lúc này.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    if (index + 1 < items.length) {
      setIndex(index + 1);
      setDraft("");
      setResult(null);
      setErrorMsg(null);
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Thử thách dịch lại có độ trễ"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
    >
      <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant shadow-2xl p-gutter-lg flex flex-col gap-gutter-md">
        <header className="flex items-start justify-between gap-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant pb-gutter-sm">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-light-secondary/15 dark:bg-dark-secondary/20 text-light-secondary dark:text-dark-secondary font-label text-label-sm font-semibold">
                {STAGE_LABEL[currentItem.stage] ?? "Ôn tập trễ"}
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                Câu {index + 1} / {items.length}
              </span>
            </div>
            <h2 className="font-headline text-headline-sm text-light-on-surface dark:text-dark-on-surface">
              Thử thách Dịch lại (Không gợi ý)
            </h2>
            <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Bài gốc: <strong>{currentItem.lesson_title}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
        </header>

        <div className="rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-primary/30 dark:border-dark-primary/40 p-gutter-md">
          <p className="font-label text-label-sm text-light-primary dark:text-dark-primary font-semibold mb-1">
            Câu tiếng Việt cần dịch lại:
          </p>
          <p className="font-body text-body-lg text-light-on-surface dark:text-dark-on-surface leading-relaxed">
            {currentItem.source_vi}
          </p>
        </div>

        {!result ? (
          <div className="flex flex-col gap-gutter-sm">
            <label
              htmlFor="retranslation-input"
              className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
            >
              Hãy tự dịch lại hoàn toàn theo trí nhớ (không có gợi ý từ vựng hay khung câu):
            </label>
            <textarea
              id="retranslation-input"
              rows={4}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Nhập bản dịch tiếng Anh của bạn tại đây..."
              className="w-full rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md font-body text-body-lg text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
            />
            {errorMsg && (
              <p className="font-label text-label-sm text-light-error dark:text-dark-error">
                {errorMsg}
              </p>
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Để sau
              </button>
              <button
                type="button"
                disabled={submitting || !draft.trim()}
                onClick={handleSubmit}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg disabled:opacity-45"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {submitting ? "hourglass_top" : "fact_check"}
                </span>
                <span>{submitting ? "Đang đối chiếu..." : "Kiểm tra tiến bộ"}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center gap-2 font-label text-label-sm">
              <span
                className={`px-3 py-1 rounded-full font-semibold ${
                  result.passed
                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                }`}
              >
                {result.completed
                  ? "🎉 Hoàn thành chuỗi 3→7→21 ngày!"
                  : result.passed
                    ? `✓ Đạt! Hẹn lại mốc ${result.new_stage === 1 ? "7 ngày" : "21 ngày"}`
                    : "↻ Cần ôn thêm — hẹn lại sau 2 ngày"}
              </span>
              <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary tabular-nums">
                Chính xác: {result.accuracy_score}/100
              </span>
              <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-tertiary dark:text-dark-tertiary tabular-nums">
                Tự nhiên: {result.fluency_score}/100
              </span>
            </div>

            <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-1.5">
              <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                <strong>Nhận xét tiến bộ:</strong> {result.fixed_old_errors_vi}
              </p>
              {result.remaining_feedback_vi && (
                <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Gợi ý thêm: {result.remaining_feedback_vi}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
              <div className="rounded-lg border border-light-outline-variant dark:border-dark-outline-variant p-3 bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                <p className="font-label text-label-sm font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant mb-1">
                  Bản dịch cũ
                </p>
                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                  {result.original_translation}
                </p>
              </div>
              <div className="rounded-lg border border-light-primary/40 dark:border-dark-primary/40 p-3 bg-light-primary/5 dark:bg-dark-primary/10">
                <p className="font-label text-label-sm font-semibold text-light-primary dark:text-dark-primary mb-1">
                  Bản mới (Diff vs bản cũ)
                </p>
                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                  {diffTokens.map((tok, i) =>
                    tok.type === "remove" ? (
                      <del
                        key={i}
                        className="bg-red-500/15 text-red-700 dark:text-red-300 line-through rounded px-0.5"
                      >
                        {tok.text}
                      </del>
                    ) : tok.type === "add" ? (
                      <ins
                        key={i}
                        className="bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 no-underline font-medium rounded px-0.5"
                      >
                        {tok.text}
                      </ins>
                    ) : (
                      <span key={i}>{tok.text}</span>
                    )
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-light-tertiary/40 dark:border-dark-tertiary/40 p-3 bg-light-surface-container-lowest dark:bg-dark-surface-container-low">
                <p className="font-label text-label-sm font-semibold text-light-tertiary dark:text-dark-tertiary mb-1">
                  Native Polish tham khảo
                </p>
                <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                  {result.original_native_polish || result.native_polish}
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg"
              >
                <span>{index + 1 < items.length ? "Câu tiếp theo" : "Hoàn tất"}</span>
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
