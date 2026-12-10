import { useEffect, useState } from "react";
import { Bot, CheckCircle2, Copy, Cpu, Database, Eye, EyeOff, KeyRound, PlugZap, Save, Sparkles } from "lucide-react";
import { api } from "../api/client";
import { SettingsCat } from "../components/CartoonCats";
import { SelectionList, TaskCard, type SelectionListOption } from "../components/pin-ui";
import type { AppSettings } from "../types";

interface SettingsPageProps {
  onAnkiStatusChange: (connected: boolean) => void;
}

const PROVIDER_OPTIONS: SelectionListOption[] = [
  {
    id: "gemini",
    title: "Google Gemini",
    description: "Khuyên dùng — Có Free tier (Flash-Lite cho Bước 1, Flash cho Bước 2)",
    badge: "Free tier",
    icon: <Sparkles size={18} aria-hidden="true" />,
  },
  {
    id: "anthropic",
    title: "Anthropic Claude",
    description: "Haiku / Sonnet — Văn phong tự nhiên và phân tích lỗi MQM tinh tế",
    badge: "Haiku / Sonnet",
    icon: <Bot size={18} aria-hidden="true" />,
  },
  {
    id: "openai",
    title: "OpenAI",
    description: "GPT (gpt-4.1-mini & gpt-4.1) — Cân bằng tốc độ và độ chính xác",
    badge: "GPT",
    icon: <Cpu size={18} aria-hidden="true" />,
  },
];

export function SettingsPage({ onAnkiStatusChange }: SettingsPageProps) {
  const [settings, setSettings] = useState<AppSettings>({
    provider: "gemini",
    step1_model: "gemini-3.1-flash-lite",
    step2_model: "gemini-3.8-flash",
    api_key: "",
    anki_url: "http://127.0.0.1:8765",
    anki_deck: "DailyTranslate::FSRS",
    supabase_url: "",
    supabase_key: "",
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [ankiTestMsg, setAnkiTestMsg] = useState<string | null>(null);
  const [ankiConnected, setAnkiConnected] = useState<boolean | null>(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showSupabaseKey, setShowSupabaseKey] = useState(false);
  const [supabaseTestMsg, setSupabaseTestMsg] = useState<string | null>(null);
  const [supabaseConnected, setSupabaseConnected] = useState<boolean | null>(null);
  const [showSupabaseSql, setShowSupabaseSql] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    api.getSettings().then(setSettings).catch(() => {});
  }, []);

  const handleProviderChange = (provider: string) => {
    if (provider === "gemini") {
      setSettings((s) => ({
        ...s,
        provider,
        step1_model: "gemini-3.1-flash-lite",
        step2_model: "gemini-3.8-flash",
      }));
    } else if (provider === "anthropic") {
      setSettings((s) => ({
        ...s,
        provider,
        step1_model: "claude-haiku-4-5",
        step2_model: "claude-sonnet-4-5",
      }));
    } else {
      setSettings((s) => ({
        ...s,
        provider,
        step1_model: "gpt-4.1-mini",
        step2_model: "gpt-4.1",
      }));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg(null);
    const updated = await api.saveSettings(settings);
    setSettings(updated);
    setSavedMsg("Đã lưu cấu hình cục bộ thành công!");
  };

  const handleTestAnki = async () => {
    setAnkiTestMsg(null);
    const res = await api.ankiStatus();
    setAnkiConnected(res.connected);
    onAnkiStatusChange(res.connected);
    if (res.connected) {
      setAnkiTestMsg(`Kết nối AnkiConnect thành công (Phiên bản API v${res.version})!`);
    } else {
      setAnkiTestMsg(`Chưa kết nối được AnkiConnect (${res.error || "Hãy mở Anki Desktop và cài add-on 2055492159"}).`);
    }
  };

  const SUPABASE_SQL = `create table if not exists dt_decks (
  id text primary key,
  title text not null,
  description text not null default '',
  card_count integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists dt_cards (
  id text primary key,
  deck_id text not null references dt_decks(id) on delete cascade,
  word_en text not null,
  meaning_vi text not null,
  example_en text not null default '',
  grammar_note text not null default '',
  lesson_title text not null default '',
  created_at timestamptz not null default now()
);

alter table dt_decks enable row level security;
alter table dt_cards enable row level security;
grant all on table public.dt_decks to anon, authenticated;
grant all on table public.dt_cards to anon, authenticated;
drop policy if exists "Allow anon all dt_decks" on dt_decks;
drop policy if exists "Allow anon all dt_cards" on dt_cards;
create policy "Allow anon all dt_decks" on dt_decks for all to anon using (true) with check (true);
create policy "Allow anon all dt_cards" on dt_cards for all to anon using (true) with check (true);`;

  const handleTestSupabase = async () => {
    setSupabaseTestMsg(null);
    const updated = await api.saveSettings(settings);
    setSettings(updated);
    const res = await api.supabaseStatus();
    setSupabaseConnected(res.connected);
    if (res.connected) {
      setSupabaseTestMsg("Kết nối Supabase & bảng dt_decks / dt_cards thành công!");
    } else {
      setSupabaseTestMsg(res.error || "Chưa kết nối được Supabase.");
    }
  };

  const providerBadge =
    settings.provider === "gemini" ? "Gemini" : settings.provider === "anthropic" ? "Claude" : "OpenAI";

  return (
    <div style={{ maxWidth: 760, margin: "0 auto" }}>
      <form onSubmit={handleSave} style={{ display: "grid", gap: 18 }}>
        {/* Header Banner */}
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
          <SettingsCat />
          <div>
            <h1 style={{ fontSize: "1.25rem", margin: "0 0 4px" }}>Cấu hình AI & AnkiConnect</h1>
            <p style={{ fontSize: "0.88rem", color: "var(--color-text-muted)", margin: 0 }}>
              Hỗ trợ định tuyến lai (model nhẹ cho Bước 1 sinh gợi ý, model mạnh cho Bước 2 chấm lỗi MQM). Nếu để trống API Key, hệ thống chạy ở chế độ Offline mẫu.
            </p>
          </div>
        </section>

        {/* LLM Provider & Models */}
        <TaskCard
          title="Nhà cung cấp LLM & Mô hình"
          subtitle="Chọn nền tảng AI và tuỳ chỉnh model cho từng bước D2R"
          icon={<Sparkles size={18} color="var(--color-primary)" aria-hidden="true" />}
          badge={providerBadge}
          badgeTone="orange"
        >
          <div className="form-field">
            <span className="form-label">Nhà cung cấp LLM</span>
            <SelectionList
              options={PROVIDER_OPTIONS}
              value={settings.provider}
              onChange={handleProviderChange}
              ariaLabel="Nhà cung cấp LLM"
            />
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            <div className="form-field">
              <label htmlFor="step1-model" className="form-label">Model Bước 1 (Sinh giàn giáo)</label>
              <input
                id="step1-model"
                className="form-input"
                value={settings.step1_model}
                onChange={(e) => setSettings({ ...settings, step1_model: e.target.value })}
              />
            </div>
            <div className="form-field">
              <label htmlFor="step2-model" className="form-label">Model Bước 2 (Chấm lỗi MQM)</label>
              <input
                id="step2-model"
                className="form-input"
                value={settings.step2_model}
                onChange={(e) => setSettings({ ...settings, step2_model: e.target.value })}
              />
            </div>
          </div>

          <div className="form-field" style={{ marginBottom: 0 }}>
            <label htmlFor="api-key" className="form-label" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <KeyRound size={14} color="var(--color-primary)" aria-hidden="true" />
              <span>API Key (Lưu cục bộ trong SQLite)</span>
            </label>
            <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
              <input
                id="api-key"
                type={showApiKey ? "text" : "password"}
                className="form-input"
                style={{ width: "100%", paddingRight: 44 }}
                placeholder="Để trống nếu muốn dùng thử chế độ Offline"
                value={settings.api_key}
                onChange={(e) => setSettings({ ...settings, api_key: e.target.value })}
              />
              <button
                type="button"
                onClick={() => setShowApiKey((prev) => !prev)}
                aria-label={showApiKey ? "Ẩn API Key" : "Hiện API Key"}
                style={{
                  position: "absolute",
                  right: 8,
                  display: "grid",
                  placeItems: "center",
                  width: 30,
                  height: 30,
                  borderRadius: "var(--radius-sm)",
                  border: "1px solid var(--color-border)",
                  background: "var(--color-surface-warm)",
                  color: "var(--color-text-muted)",
                }}
              >
                {showApiKey ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </TaskCard>

        {/* AnkiConnect Section */}
        <TaskCard
          title="Kết nối AnkiConnect (FSRS)"
          subtitle="Đồng bộ thẻ từ vựng sang Anki Desktop qua add-on 2055492159"
          icon={<PlugZap size={18} color="var(--color-amber)" aria-hidden="true" />}
          badge={ankiConnected === true ? "Đã kết nối" : ankiConnected === false ? "Chưa kết nối" : "Local"}
          badgeTone={ankiConnected === true ? "green" : ankiConnected === false ? "amber" : "gray"}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="anki-url" className="form-label">AnkiConnect URL</label>
              <input
                id="anki-url"
                className="form-input"
                value={settings.anki_url}
                onChange={(e) => setSettings({ ...settings, anki_url: e.target.value })}
              />
            </div>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="anki-deck" className="form-label">Tên bộ thẻ Anki (FSRS Deck)</label>
              <input
                id="anki-deck"
                className="form-input"
                value={settings.anki_deck}
                onChange={(e) => setSettings({ ...settings, anki_deck: e.target.value })}
              />
            </div>
          </div>

          {ankiTestMsg && (
            <div
              style={{
                marginTop: 14,
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                border: `1px solid ${ankiConnected ? "var(--color-success-border)" : "var(--color-yellow-border)"}`,
                background: ankiConnected ? "var(--color-success-soft)" : "var(--color-yellow-soft)",
                color: ankiConnected ? "var(--color-success)" : "var(--color-amber)",
                fontSize: "0.88rem",
                fontWeight: 500,
              }}
            >
              {ankiTestMsg}
            </div>
          )}
        </TaskCard>

        {/* Supabase Mobile Sync Configuration */}
        <TaskCard
          title="Đồng bộ Mobile Flashcard (Supabase)"
          subtitle="Đẩy bộ thẻ đã gom theo chủ đề lên Supabase để app điện thoại tự động lấy về"
          badge={supabaseConnected === true ? "Đã kết nối" : supabaseConnected === false ? "Chưa kết nối" : "Cloud Sync"}
          badgeTone={supabaseConnected === true ? "green" : supabaseConnected === false ? "amber" : "gray"}
          icon={<Database size={18} color="var(--color-primary)" aria-hidden="true" />}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="supabase-url" className="form-label">Supabase Project URL</label>
              <input
                id="supabase-url"
                className="form-input"
                placeholder="https://your-project.supabase.co"
                value={settings.supabase_url ?? ""}
                onChange={(e) => setSettings({ ...settings, supabase_url: e.target.value })}
              />
            </div>

            <div className="form-field" style={{ marginBottom: 0 }}>
              <label htmlFor="supabase-key" className="form-label">Supabase Anon / Publishable Key</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  id="supabase-key"
                  type={showSupabaseKey ? "text" : "password"}
                  className="form-input"
                  placeholder="sb_publishable_... hoặc eyJ..."
                  value={settings.supabase_key ?? ""}
                  onChange={(e) => setSettings({ ...settings, supabase_key: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "0 12px" }}
                  aria-label={showSupabaseKey ? "Ẩn Supabase Key" : "Hiện Supabase Key"}
                  onClick={() => setShowSupabaseKey((v) => !v)}
                >
                  {showSupabaseKey ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
            <button type="button" className="btn btn-outline" onClick={handleTestSupabase}>
              <Database size={15} aria-hidden="true" />
              <span>Lưu & Kiểm tra Supabase</span>
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setShowSupabaseSql((v) => !v)}
            >
              <span>{showSupabaseSql ? "Ẩn SQL tạo bảng" : "Xem SQL tạo bảng Supabase"}</span>
            </button>
          </div>

          {supabaseTestMsg && (
            <div
              style={{
                marginTop: 12,
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                border: `1px solid ${supabaseConnected ? "var(--color-success-border)" : "var(--color-yellow-border)"}`,
                background: supabaseConnected ? "var(--color-success-soft)" : "var(--color-yellow-soft)",
                color: supabaseConnected ? "var(--color-success)" : "var(--color-amber)",
                fontSize: "0.88rem",
                fontWeight: 500,
              }}
            >
              {supabaseTestMsg}
            </div>
          )}

          {showSupabaseSql && (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontSize: "0.82rem", color: "var(--color-text-muted)", fontWeight: 600 }}>
                  Dán đoạn SQL này vào Supabase → SQL Editor → Run:
                </span>
                <button
                  type="button"
                  className="btn btn-outline"
                  style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                  onClick={() => {
                    navigator.clipboard.writeText(SUPABASE_SQL);
                    setCopiedSql(true);
                    setTimeout(() => setCopiedSql(false), 2000);
                  }}
                >
                  <Copy size={13} aria-hidden="true" />
                  <span>{copiedSql ? "Đã chép!" : "Sao chép SQL"}</span>
                </button>
              </div>
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  borderRadius: "var(--radius-sm)",
                  background: "#18181b",
                  color: "#f4f4f5",
                  fontSize: "0.76rem",
                  overflowX: "auto",
                  lineHeight: 1.5,
                }}
              >
                {SUPABASE_SQL}
              </pre>
            </div>
          )}
        </TaskCard>

        {/* Save & Actions */}
        <section
          className="card"
          style={{
            padding: "16px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            background: "var(--color-card-bg)",
            borderColor: "var(--color-card-border)",
          }}
        >
          {savedMsg && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 12px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--color-success-border)",
                background: "var(--color-success-soft)",
                color: "var(--color-success)",
                fontWeight: 600,
                fontSize: "0.9rem",
              }}
            >
              <CheckCircle2 size={17} aria-hidden="true" />
              <span>{savedMsg}</span>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="submit" className="btn btn-primary">
              <Save size={16} aria-hidden="true" />
              <span>Lưu cấu hình</span>
            </button>
            <button type="button" className="btn btn-amber" onClick={handleTestAnki}>
              <PlugZap size={16} aria-hidden="true" />
              <span>Kiểm tra kết nối Anki</span>
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
