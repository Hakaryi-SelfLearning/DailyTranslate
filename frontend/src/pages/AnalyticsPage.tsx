import { useEffect, useState } from "react";
import { AlertTriangle, Award, BarChart3, CheckCircle2, Info, Layers, Target } from "lucide-react";
import { api } from "../api/client";
import { CheeringCat } from "../components/CartoonCats";
import type { AnalyticsData } from "../types";

export function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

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

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {/* Header */}
      <section className="card" style={{ padding: 20, display: "flex", alignItems: "center", gap: 14, background: "linear-gradient(135deg, #FFF7ED 0%, #FEF3C7 100%)", borderColor: "var(--color-primary-border)" }}>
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
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--color-text-muted)", fontSize: "0.84rem" }}>
            <CheckCircle2 size={16} color="var(--color-success)" aria-hidden="true" />
            <span>Bài đã hoàn thành</span>
          </div>
          <strong style={{ fontSize: "1.6rem", color: "var(--color-text)", display: "block", marginTop: 4 }}>
            {data.completed_lessons} <span style={{ fontSize: "0.9rem", fontWeight: 500, color: "var(--color-text-muted)" }}>/ {data.total_lessons} bài</span>
          </strong>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--color-text-muted)", fontSize: "0.84rem" }}>
            <Target size={16} color="var(--color-primary)" aria-hidden="true" />
            <span>Accuracy Trung Bình</span>
          </div>
          <strong style={{ fontSize: "1.6rem", color: "var(--color-primary-hover)", display: "block", marginTop: 4 }}>
            {data.avg_accuracy}/100
          </strong>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--color-text-muted)", fontSize: "0.84rem" }}>
            <Award size={16} color="var(--color-amber)" aria-hidden="true" />
            <span>Fluency Trung Bình</span>
          </div>
          <strong style={{ fontSize: "1.6rem", color: "var(--color-amber)", display: "block", marginTop: 4 }}>
            {data.avg_fluency}/100
          </strong>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--color-text-muted)", fontSize: "0.84rem" }}>
            <Layers size={16} color="var(--color-primary)" aria-hidden="true" />
            <span>Thẻ từ vựng đã lưu</span>
          </div>
          <strong style={{ fontSize: "1.6rem", color: "var(--color-text)", display: "block", marginTop: 4 }}>
            {data.total_flashcards} thẻ
          </strong>
        </div>
      </div>

      {/* Breakdown & History */}
      <div className="workspace-grid">
        {/* Error Breakdown */}
        <section className="card" style={{ padding: 22 }}>
          <h2 style={{ fontSize: "1.05rem", margin: "0 0 14px" }}>Phân bố lỗi MQM ({totalCatErrors} lỗi đã ghi nhận)</h2>

          <div style={{ marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", fontWeight: 600, marginBottom: 6 }}>
              <span>Accuracy (Sai/thiếu nghĩa): {data.error_breakdown.accuracy}</span>
              <span>Fluency/Style (Tự nhiên): {data.error_breakdown.fluency}</span>
            </div>
            <div className="analytics-stacked-bar">
              <div style={{ width: `${accErrPct}%`, background: "var(--color-primary)" }} />
              <div style={{ width: `${fluErrPct}%`, background: "var(--color-yellow)" }} />
            </div>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", fontWeight: 600, marginBottom: 6 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <AlertTriangle size={14} color="var(--color-danger)" aria-hidden="true" />
                Major (Lỗi nặng): {data.error_breakdown.major}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <Info size={14} color="var(--color-amber)" aria-hidden="true" />
                Minor (Lỗi nhẹ): {data.error_breakdown.minor}
              </span>
            </div>
            <div className="analytics-stacked-bar">
              <div style={{ width: `${majorPct}%`, background: "#EF4444" }} />
              <div style={{ width: `${minorPct}%`, background: "#F59E0B" }} />
            </div>
          </div>
        </section>

        {/* Score History */}
        <section className="card" style={{ padding: 22 }}>
          <h2 style={{ fontSize: "1.05rem", margin: "0 0 14px" }}>Điểm số Lượt 2 gần đây</h2>
          {data.score_history.length === 0 ? (
            <p style={{ color: "var(--color-text-muted)", fontSize: "0.9rem", margin: 0 }}>
              Chưa có bài hoàn thành Lượt 2 nào. Hãy hoàn thành một bài dịch để xem biểu đồ tiến bộ!
            </p>
          ) : (
            <div style={{ display: "grid", gap: 10 }}>
              {data.score_history.map((item) => (
                <div key={item.attempt_id} style={{ fontSize: "0.85rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4, gap: 8 }}>
                    <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.lesson_title}
                    </strong>
                    <span style={{ whiteSpace: "nowrap", fontWeight: 700, color: "var(--color-primary-hover)" }}>
                      Acc {item.accuracy_score} • Flu {item.fluency_score}
                    </span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                    <div className="analytics-bar-track">
                      <div className="analytics-bar-fill-acc" style={{ width: `${item.accuracy_score}%` }} />
                    </div>
                    <div className="analytics-bar-track">
                      <div className="analytics-bar-fill-flu" style={{ width: `${item.fluency_score}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Errors Journal */}
      <section className="card" style={{ padding: 22 }}>
        <h2 style={{ fontSize: "1.05rem", margin: "0 0 12px" }}>Sổ tay lỗi gần đây (Để ôn lại tránh lặp lỗi)</h2>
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
      </section>
    </div>
  );
}
