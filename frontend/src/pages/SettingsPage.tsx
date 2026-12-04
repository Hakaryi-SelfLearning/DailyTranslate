import { useEffect, useState } from "react";
import { CheckCircle2, PlugZap, Save } from "lucide-react";
import { api } from "../api/client";
import { SettingsCat } from "../components/CartoonCats";
import type { AppSettings } from "../types";

interface SettingsPageProps {
  onAnkiStatusChange: (connected: boolean) => void;
}

export function SettingsPage({ onAnkiStatusChange }: SettingsPageProps) {
  const [settings, setSettings] = useState<AppSettings>({
    provider: "gemini",
    step1_model: "gemini-3.1-flash-lite",
    step2_model: "gemini-3.8-flash",
    api_key: "",
    anki_url: "http://127.0.0.1:8765",
    anki_deck: "DailyTranslate::FSRS",
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [ankiTestMsg, setAnkiTestMsg] = useState<string | null>(null);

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
    onAnkiStatusChange(res.connected);
    if (res.connected) {
      setAnkiTestMsg(`Kết nối AnkiConnect thành công (Phiên bản API v${res.version})!`);
    } else {
      setAnkiTestMsg(`Chưa kết nối được AnkiConnect (${res.error || "Hãy mở Anki Desktop và cài add-on 2055492159"}).`);
    }
  };

  return (
    <div style={{ maxWidth: 740, margin: "0 auto" }}>
      <form className="card" style={{ padding: 24 }} onSubmit={handleSave}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
          <SettingsCat />
          <div>
            <h1 style={{ fontSize: "1.25rem", margin: "0 0 4px" }}>Cấu hình AI & AnkiConnect</h1>
            <p style={{ fontSize: "0.88rem", color: "var(--color-text-muted)", margin: 0 }}>
              Hỗ trợ định tuyến lai (model nhẹ cho Bước 1 sinh gợi ý, model mạnh cho Bước 2 chấm lỗi MQM). Nếu để trống API Key, hệ thống chạy ở chế độ Offline mẫu.
            </p>
          </div>
        </div>

        <div className="form-field">
          <label htmlFor="provider-select" className="form-label">Nhà cung cấp LLM</label>
          <select
            id="provider-select"
            className="form-select"
            value={settings.provider}
            onChange={(e) => handleProviderChange(e.target.value)}
          >
            <option value="gemini">Google Gemini (Khuyên dùng — có Free tier)</option>
            <option value="anthropic">Anthropic Claude (Haiku / Sonnet)</option>
            <option value="openai">OpenAI (GPT)</option>
          </select>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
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

        <div className="form-field">
          <label htmlFor="api-key" className="form-label">API Key (Lưu cục bộ trong SQLite)</label>
          <input
            id="api-key"
            type="password"
            className="form-input"
            placeholder="Để trống nếu muốn dùng thử chế độ Offline"
            value={settings.api_key}
            onChange={(e) => setSettings({ ...settings, api_key: e.target.value })}
          />
        </div>

        <hr style={{ border: "none", borderTop: "1px solid var(--color-border)", margin: "20px 0" }} />

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div className="form-field">
            <label htmlFor="anki-url" className="form-label">AnkiConnect URL</label>
            <input
              id="anki-url"
              className="form-input"
              value={settings.anki_url}
              onChange={(e) => setSettings({ ...settings, anki_url: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label htmlFor="anki-deck" className="form-label">Tên bộ thẻ Anki (FSRS Deck)</label>
            <input
              id="anki-deck"
              className="form-input"
              value={settings.anki_deck}
              onChange={(e) => setSettings({ ...settings, anki_deck: e.target.value })}
            />
          </div>
        </div>

        {savedMsg && (
          <div style={{ display: "flex", alignItems: "center", gap: 7, color: "var(--color-success)", fontWeight: 600, marginBottom: 12 }}>
            <CheckCircle2 size={17} aria-hidden="true" />
            <span>{savedMsg}</span>
          </div>
        )}

        {ankiTestMsg && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              background: "var(--color-yellow-soft)",
              color: "var(--color-amber)",
              fontSize: "0.88rem",
              marginBottom: 14,
            }}
          >
            {ankiTestMsg}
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
      </form>
    </div>
  );
}
