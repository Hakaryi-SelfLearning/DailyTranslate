import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  AlertTriangle,
  Award,
  BarChart3,
  BookOpenCheck,
  CheckCircle2,
  Info,
  Layers,
  Target,
  TrendingUp,
} from "lucide-react";
import { api } from "../api/client";
import { CheeringCat } from "../components/CartoonCats";
import { TaskCard } from "../components/pin-ui";
import type { AnalyticsData } from "../types";

const BAR_EASE = [0.22, 1, 0.36, 1] as const;

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const reducedMotion = useReducedMotion() ?? false;

  useEffect(() => {
    api
      .getAnalytics()
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--color-text-muted)" }}>
        Đang tải thống kê học tập...
      </div>
    );
  }

  if (!data) {
    return (
      <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--color-danger)" }}>
        Không thể tải dữ liệu thống kê.
      </div>
    );
  }

  const totalCatErrors = data.error_breakdown.accuracy + data.error_breakdown.fluency;
  const accErrPct = totalCatErrors ? Math.round((data.error_breakdown.accuracy / totalCatErrors) * 100) : 0;
  const fluErrPct = totalCatErrors ? 100 - accErrPct : 0;

  const totalSevErrors = data.error_breakdown.major + data.error_breakdown.minor;
  const majorPct = totalSevErrors ? Math.round((data.error_breakdown.major / totalSevErrors) * 100) : 0;
  const minorPct = totalSevErrors ? 100 - majorPct : 0;

  const lessonComplete = data.total_lessons > 0 && data.completed_lessons >= data.total_lessons;
  const accuracyTone = data.avg_accuracy >= 85 ? "green" : data.avg_accuracy >= 70 ? "orange" : "amber";
  const fluencyTone = data.avg_fluency >= 85 ? "green" : data.avg_fluency >= 70 ? "amber" : "orange";
  const barTransition = reducedMotion ? { duration: 0 } : { duration: 0.55, ease: BAR_EASE };

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {/* Header */}
      <section
        className="card"
        style={{
          padding: 20,
          display: "flex",
          alignItems: "center",
          gap: 14,
          background: "var(--color-mascot-bg)",
          borderColor: "var(--color-primary-border)",
        }}
      >
        <CheeringCat />
        <div>
          <h1 style={{ fontSize: "1.25rem", margin: "0 0 4px", display: "flex", alignItems: "center", gap: 8 }}>
            <BarChart3 size={21} color="var(--color-primary)" aria-hidden="true" />
            <span>Thống Kê Tiến Bộ & Sổ Tay Lỗi MQM</span>
          </h1>
          <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
            Theo dõi nhóm lỗi bạn hay gặp qua từng lượt dịch để tự điều chỉnh có chủ đích.
          </p>
        </div>
      </section>

      {/* 4 KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 14 }}>
        <TaskCard
          title="Bài đã hoàn thành"
          subtitle="Tiến độ lộ trình"
          icon={<CheckCircle2 size={18} color="var(--color-success)" aria-hidden="true" />}
          kpiValue={data.completed_lessons}
          kpiUnit={`/ ${data.total_lessons} bài`}
          badge={lessonComplete ? "Hoàn tất" : "Tiến độ"}
          badgeTone="green"
          progress={{
            value: data.completed_lessons,
            max: Math.max(data.total_lessons, 1),
            label: `${data.completed_lessons}/${data.total_lessons}`,
          }}
        />

        <TaskCard
          title="Accuracy Trung Bình"
          subtitle="Độ chính xác nghĩa"
          icon={<Target size={18} color="var(--color-primary)" aria-hidden="true" />}
          kpiValue={data.avg_accuracy}
          kpiUnit="/100"
          badge={data.avg_accuracy >= 85 ? "Tốt" : data.avg_accuracy >= 70 ? "Khá" : "Đang luyện"}
          badgeTone={accuracyTone}
          progress={{
            value: data.avg_accuracy,
            max: 100,
            label: "Điểm",
          }}
        />

        <TaskCard
          title="Fluency Trung Bình"
          subtitle="Độ tự nhiên & văn phong"
          icon={<Award size={18} color="var(--color-amber)" aria-hidden="true" />}
          kpiValue={data.avg_fluency}
          kpiUnit="/100"
          badge={data.avg_fluency >= 85 ? "Tự nhiên" : data.avg_fluency >= 70 ? "Ổn định" : "Đang luyện"}
          badgeTone={fluencyTone}
          progress={{
            value: data.avg_fluency,
            max: 100,
            label: "Điểm",
          }}
        />

        <TaskCard
          title="Thẻ từ vựng đã lưu"
          subtitle="Sẵn sàng ôn tập FSRS"
          icon={<Layers size={18} color="var(--color-primary)" aria-hidden="true" />}
          kpiValue={data.total_flashcards}
          kpiUnit="thẻ"
          badge={`${data.total_attempts} lượt dịch`}
          badgeTone="violet"
        />
      </div>

      {/* Breakdown & History */}
      <div className="workspace-grid">
        {/* Error Breakdown */}
        <TaskCard
          title="Phân bố lỗi MQM"
          subtitle="Tỷ lệ nhóm lỗi & mức độ nghiêm trọng"
          icon={<AlertTriangle size={18} color="var(--color-danger)" aria-hidden="true" />}
          kpiValue={totalCatErrors}
          kpiUnit="lỗi đã ghi nhận"
          badge={data.error_breakdown.major > 0 ? `${data.error_breakdown.major} lỗi nặng` : "Kiểm soát tốt"}
          badgeTone={data.error_breakdown.major > 0 ? "red" : "green"}
        >
          <div style={{ display: "grid", gap: 16 }}>
            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                <span>Accuracy (Sai/thiếu nghĩa): {data.error_breakdown.accuracy}</span>
                <span>Fluency/Style (Tự nhiên): {data.error_breakdown.fluency}</span>
              </div>
              <div
                className="analytics-stacked-bar"
                role="img"
                aria-label={`Accuracy ${accErrPct}%, Fluency ${fluErrPct}%`}
              >
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${accErrPct}%` }}
                  transition={barTransition}
                  style={{ height: "100%", background: "var(--color-primary)" }}
                />
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${fluErrPct}%` }}
                  transition={barTransition}
                  style={{ height: "100%", background: "var(--color-yellow)" }}
                />
              </div>
            </div>

            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  marginBottom: 6,
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <AlertTriangle size={14} color="var(--color-danger)" aria-hidden="true" />
                  Major (Lỗi nặng): {data.error_breakdown.major}
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <Info size={14} color="var(--color-amber)" aria-hidden="true" />
                  Minor (Lỗi nhẹ): {data.error_breakdown.minor}
                </span>
              </div>
              <div
                className="analytics-stacked-bar"
                role="img"
                aria-label={`Major ${majorPct}%, Minor ${minorPct}%`}
              >
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${majorPct}%` }}
                  transition={barTransition}
                  style={{ height: "100%", background: "var(--color-danger)" }}
                />
                <motion.div
                  initial={reducedMotion ? false : { width: "0%" }}
                  animate={{ width: `${minorPct}%` }}
                  transition={barTransition}
                  style={{ height: "100%", background: "var(--color-yellow-border)" }}
                />
              </div>
            </div>
          </div>
        </TaskCard>

        {/* Score History */}
        <TaskCard
          title="Điểm số Lượt 2 gần đây"
          subtitle="Accuracy (cam) & Fluency (vàng)"
          icon={<TrendingUp size={18} color="var(--color-primary)" aria-hidden="true" />}
          badge={`${data.score_history.length} bài`}
          badgeTone="orange"
        >
          {data.score_history.length === 0 ? (
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", margin: 0 }}>
              Chưa có bài hoàn thành Lượt 2 nào. Hãy hoàn thành một bài dịch để xem biểu đồ tiến bộ!
            </p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {data.score_history.map((item, idx) => (
                <div key={item.attempt_id} style={{ fontSize: "0.85rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, gap: 8 }}>
                    <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.lesson_title}
                    </strong>
                    <span style={{ whiteSpace: "nowrap", fontWeight: 700, color: "var(--color-primary)" }}>
                      Acc {item.accuracy_score} • Flu {item.fluency_score}
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    <div className="analytics-bar-track">
                      <motion.div
                        className="analytics-bar-fill-acc"
                        initial={reducedMotion ? false : { width: "0%" }}
                        animate={{ width: `${item.accuracy_score}%` }}
                        transition={
                          reducedMotion ? { duration: 0 } : { duration: 0.5, ease: BAR_EASE, delay: idx * 0.04 }
                        }
                      />
                    </div>
                    <div className="analytics-bar-track">
                      <motion.div
                        className="analytics-bar-fill-flu"
                        initial={reducedMotion ? false : { width: "0%" }}
                        animate={{ width: `${item.fluency_score}%` }}
                        transition={
                          reducedMotion ? { duration: 0 } : { duration: 0.5, ease: BAR_EASE, delay: idx * 0.04 + 0.05 }
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TaskCard>
      </div>

      {/* Recent Errors Journal */}
      <TaskCard
        title="Sổ tay lỗi gần đây (Để ôn lại tránh lặp lỗi)"
        subtitle="Tổng hợp lỗi nổi bật từ các lượt dịch"
        icon={<BookOpenCheck size={18} color="var(--color-amber)" aria-hidden="true" />}
        badge={`${data.recent_errors.length} ghi chú`}
        badgeTone="amber"
        collapsible
      >
        {data.recent_errors.length === 0 ? (
          <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", margin: 0 }}>
            Chưa có lỗi nào được ghi nhận. Khi bạn nộp Lượt 1, các lỗi cần chú ý sẽ tự động lưu vào sổ tay này.
          </p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {data.recent_errors.map((err, i) => {
              const isMajor = err.severity.toLowerCase() === "major";
              return (
                <div key={i} className="hint-card" style={{ marginBottom: 0 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
                    <span className={`badge ${isMajor ? "badge-danger" : "badge-yellow"}`}>
                      {isMajor ? <AlertTriangle size={12} aria-hidden="true" /> : <Info size={12} aria-hidden="true" />}
                      <span>{err.severity}</span>
                    </span>
                    <span className="badge badge-neutral">{err.category}</span>
                    <strong>{err.span_error}</strong>
                    <span style={{ fontSize: "0.78rem", color: "var(--color-text-subtle)" }}>
                      • {err.lesson_title}
                    </span>
                  </div>
                  <div style={{ fontSize: "0.88rem", color: "var(--color-text)" }}>{err.hint_to_fix}</div>
                </div>
              );
            })}
          </div>
        )}
      </TaskCard>
    </div>
  );
}
