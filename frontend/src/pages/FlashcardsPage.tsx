import { useEffect, useState } from "react";
import { CheckCircle2, Download, RotateCw, Trash2, UploadCloud } from "lucide-react";
import { api } from "../api/client";
import { SleepingCat } from "../components/CartoonCats";
import type { Flashcard } from "../types";

export function FlashcardsPage() {
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadCards = async () => {
    const data = await api.listFlashcards();
    setCards(data);
  };

  useEffect(() => {
    loadCards().catch(() => {});
  }, []);

  const handleSyncAll = async () => {
    setSyncing(true);
    setSyncStatus(null);
    try {
      const res = await api.ankiSync();
      setSyncStatus(res.message || `Đã đồng bộ ${res.synced_count} thẻ sang Anki (FSRS)!`);
      await loadCards();
    } catch (err) {
      setSyncStatus(err instanceof Error ? err.message : "Lỗi đồng bộ AnkiConnect.");
    } finally {
      setSyncing(false);
    }
  };

  const handleExportCsv = () => {
    const rows = cards.map(
      (c) =>
        `"${c.front_vi.replace(/"/g, '""')}";"${c.back_en.replace(/"/g, '""')}${
          c.note ? ` — ${c.note.replace(/"/g, '""')}` : ""
        }"`
    );
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "daily_translate_anki_cards.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const activeCard = cards[reviewIndex] ?? null;

  return (
    <div style={{ display: "grid", gap: 20 }}>
      {/* Header & Sync Controls */}
      <section
        className="card"
        style={{
          padding: 20,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <SleepingCat />
          <div>
            <h1 style={{ fontSize: "1.2rem", margin: "0 0 4px" }}>Kho Thẻ Lỗi L1 → L2 & AnkiConnect (FSRS)</h1>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--color-text-muted)" }}>
              Mặt trước là cụm tiếng Việt ngữ cảnh, mặt sau là collocation/cấu trúc tiếng Anh chuẩn để duy trì chiều truy xuất chủ động.
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-outline" onClick={handleExportCsv} disabled={!cards.length}>
            <Download size={16} aria-hidden="true" />
            <span>Xuất CSV cho Anki</span>
          </button>
          <button type="button" className="btn btn-primary" onClick={handleSyncAll} disabled={syncing || !cards.length}>
            <UploadCloud size={16} aria-hidden="true" />
            <span>{syncing ? "Đang đồng bộ..." : "Đẩy thẻ mới sang Anki"}</span>
          </button>
        </div>
      </section>

      {syncStatus && (
        <div className="card" style={{ padding: "12px 16px", background: "var(--color-yellow-soft)", color: "var(--color-amber)", fontWeight: 600 }}>
          {syncStatus}
        </div>
      )}

      {/* Interactive Active Recall Deck */}
      {activeCard ? (
        <section className="card" style={{ padding: 24, textAlign: "center" }}>
          <div style={{ fontSize: "0.85rem", color: "var(--color-text-muted)", marginBottom: 12 }}>
            Ôn tập nhanh tại chỗ • Thẻ {reviewIndex + 1} / {cards.length}
          </div>

          <button
            type="button"
            onClick={() => setFlipped((f) => !f)}
            style={{
              width: "100%",
              maxWidth: 620,
              minHeight: 190,
              margin: "0 auto",
              padding: 26,
              borderRadius: "var(--radius-lg)",
              border: `2px solid ${flipped ? "var(--color-primary)" : "var(--color-yellow-border)"}`,
              background: flipped ? "var(--color-surface-warm)" : "var(--color-surface-amber)",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              alignItems: "center",
              gap: 10,
            }}
          >
            <span className={`badge ${flipped ? "badge-orange" : "badge-yellow"}`}>
              {flipped ? "Mặt sau (Tiếng Anh)" : "Mặt trước (Tiếng Việt — Bấm để lật)"}
            </span>
            <div style={{ fontSize: "1.22rem", fontWeight: 700, color: "var(--color-text)" }}>
              {flipped ? activeCard.back_en : activeCard.front_vi}
            </div>
            {flipped && activeCard.note && (
              <div style={{ fontSize: "0.9rem", color: "var(--color-text-muted)" }}>{activeCard.note}</div>
            )}
          </button>

          <div style={{ display: "flex", justifyContent: "center", gap: 10, marginTop: 16 }}>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setFlipped(false);
                setReviewIndex((i) => (i - 1 + cards.length) % cards.length);
              }}
            >
              Thẻ trước
            </button>
            <button type="button" className="btn btn-amber" onClick={() => setFlipped((f) => !f)}>
              <RotateCw size={15} aria-hidden="true" /> Lật thẻ
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setFlipped(false);
                setReviewIndex((i) => (i + 1) % cards.length);
              }}
            >
              Thẻ tiếp theo
            </button>
          </div>
        </section>
      ) : (
        <div className="card" style={{ padding: 32, textAlign: "center", color: "var(--color-text-muted)" }}>
          Chưa có thẻ nào. Hãy hoàn thành Lượt 2 (Revise) ở một bài dịch để hệ thống tự trích xuất thẻ từ lỗi của bạn!
        </div>
      )}

      {/* Card Table */}
      {cards.length > 0 && (
        <section className="card" style={{ padding: 22 }}>
          <h2 style={{ fontSize: "1.05rem", margin: "0 0 12px" }}>Tất cả thẻ đã lưu ({cards.length})</h2>
          <div style={{ display: "grid", gap: 8 }}>
            {cards.map((c) => (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 14px",
                  border: "1px solid var(--color-border)",
                  borderRadius: "var(--radius-md)",
                  flexWrap: "wrap",
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{c.front_vi}</div>
                  <div style={{ color: "var(--color-primary-hover)", fontWeight: 600 }}>{c.back_en}</div>
                  {c.note && <div style={{ fontSize: "0.82rem", color: "var(--color-text-muted)" }}>{c.note}</div>}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className={`badge ${c.anki_synced ? "badge-success" : "badge-neutral"}`}>
                    {c.anki_synced && <CheckCircle2 size={12} aria-hidden="true" />}
                    <span>{c.anki_synced ? "Đã vào Anki" : "Chưa đồng bộ"}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn-danger-outline"
                    style={{ padding: "5px 8px" }}
                    aria-label={`Xóa thẻ ${c.front_vi}`}
                    onClick={async () => {
                      await api.deleteFlashcard(c.id);
                      await loadCards();
                    }}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
