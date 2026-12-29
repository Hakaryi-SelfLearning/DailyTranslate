import { useEffect, useMemo, useState } from "react";
import { computeWordDiff } from "../utils/wordDiff";

interface WordDiffBoxProps {
  round1Text?: string;
  round2Text: string;
  nativePolishText: string;
}

export function WordDiffBox({
  round1Text,
  round2Text,
  nativePolishText,
}: WordDiffBoxProps) {
  const hasRound1 = Boolean(round1Text && round1Text.trim());
  const [activeTab, setActiveTab] = useState<"r1_r2" | "r2_polish">(
    hasRound1 ? "r1_r2" : "r2_polish"
  );

  useEffect(() => {
    setActiveTab(hasRound1 ? "r1_r2" : "r2_polish");
  }, [hasRound1, round1Text, round2Text, nativePolishText]);

  const tokens = useMemo(() => {
    if (activeTab === "r1_r2") {
      if (!hasRound1) return [];
      return computeWordDiff(round1Text || "", round2Text || "");
    }
    return computeWordDiff(round2Text || "", nativePolishText || "");
  }, [activeTab, hasRound1, round1Text, round2Text, nativePolishText]);

  const hasChanges = tokens.some((t) => t.type !== "equal");

  return (
    <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-label text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface">
          <span
            className="material-symbols-outlined text-title-md text-light-primary dark:text-dark-primary"
            aria-hidden="true"
          >
            difference
          </span>
          <span>So sánh thay đổi từng từ</span>
        </div>

        <div className="inline-flex p-1 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          <button
            type="button"
            onClick={() => setActiveTab("r1_r2")}
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors ${
              activeTab === "r1_r2"
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
            }`}
          >
            Nháp 1 → Bản sửa 2
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("r2_polish")}
            className={`px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors ${
              activeTab === "r2_polish"
                ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
            }`}
          >
            Bản sửa 2 → Native Polish
          </button>
        </div>
      </div>

      {activeTab === "r1_r2" && !hasRound1 ? (
        <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant italic">
          Bạn đã nộp thẳng Lượt 2 — thử bấm <strong>“Chẩn đoán nháp (Lượt 1)”</strong> trước khi nộp để thấy rõ tiến trình tự sửa lỗi của mình.
        </p>
      ) : !hasChanges ? (
        <p className="font-body text-body-md text-light-primary dark:text-dark-primary">
          Hai phiên bản hoàn toàn giống nhau — không có thay đổi nào cần chỉnh!
        </p>
      ) : (
        <p className="font-body text-body-md leading-relaxed text-light-on-surface dark:text-dark-on-surface whitespace-pre-wrap">
          {tokens.map((tok, idx) => {
            if (tok.type === "remove") {
              return (
                <del
                  key={idx}
                  className="bg-red-500/15 dark:bg-red-400/20 text-red-700 dark:text-red-300 line-through rounded px-0.5 decoration-red-500/70"
                >
                  {tok.text}
                </del>
              );
            }
            if (tok.type === "add") {
              return (
                <ins
                  key={idx}
                  className="bg-emerald-500/15 dark:bg-emerald-400/20 text-emerald-800 dark:text-emerald-200 font-medium no-underline rounded px-0.5"
                >
                  {tok.text}
                </ins>
              );
            }
            return <span key={idx}>{tok.text}</span>;
          })}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-500/30 border border-red-500/50" />
          Đã bỏ / sửa
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/30 border border-emerald-500/50" />
          Đã thêm / cải thiện
        </span>
      </div>
    </div>
  );
}
