import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { AppSettings } from "../types";
import { handleGlowPointerMove, spawnNeonRipple } from "../utils/interactiveEffects";

interface SettingsPageProps {
  onAnkiStatusChange: (connected: boolean) => void;
}

const PROVIDER_CARDS = [
  {
    id: "gemini",
    title: "Google Gemini",
    badge: "Miễn phí",
    description: "Tốc độ nhanh, hiểu tiếng Việt tốt và chỉ lỗi rõ ràng.",
  },
  {
    id: "anthropic",
    title: "Anthropic Claude",
    badge: "Văn phong",
    description: "Diễn đạt tự nhiên, phân tích sắc thái câu chữ tinh tế.",
  },
  {
    id: "openai",
    title: "ChatGPT (OpenAI)",
    badge: "Ổn định",
    description: "Chấm lỗi nhất quán, tạo thẻ từ vựng chính xác.",
  },
] as const;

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

create table if not exists dt_flashcards (
  id text primary key,
  user_id text not null default 'guest',
  lesson_title text not null default '',
  front_vi text not null,
  back_en text not null,
  pos text not null default '',
  note text not null default '',
  anki_synced boolean not null default false,
  created_at timestamptz not null default now()
);

alter table dt_decks enable row level security;
alter table dt_cards enable row level security;
alter table dt_flashcards enable row level security;
grant all on table public.dt_decks to anon, authenticated;
grant all on table public.dt_cards to anon, authenticated;
grant all on table public.dt_flashcards to anon, authenticated;
drop policy if exists "Allow anon all dt_decks" on dt_decks;
drop policy if exists "Allow anon all dt_cards" on dt_cards;
drop policy if exists "Allow anon all dt_flashcards" on dt_flashcards;
create policy "Allow anon all dt_decks" on dt_decks for all to anon using (true) with check (true);
create policy "Allow anon all dt_cards" on dt_cards for all to anon using (true) with check (true);
create policy "Allow anon all dt_flashcards" on dt_flashcards for all to anon using (true) with check (true);`;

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
    setSavedMsg("Đã lưu cài đặt thành công trên máy của bạn!");
  };

  const handleTestAnki = async () => {
    setAnkiTestMsg(null);
    const updated = await api.saveSettings(settings);
    setSettings(updated);
    const res = await api.ankiStatus();
    setAnkiConnected(res.connected);
    onAnkiStatusChange(res.connected);
    if (res.connected) {
      setAnkiTestMsg(
        `Kết nối thành công (Phiên bản v${res.version}) · Sẵn sàng gửi thẻ vào bộ "${settings.anki_deck}".`
      );
    } else {
      setAnkiTestMsg(
        `Chưa kết nối được ứng dụng Anki (${res.error || "Hãy mở Anki trên máy tính và cài tiện ích 2055492159"}).`
      );
    }
  };

  const handleTestSupabase = async () => {
    setSupabaseTestMsg(null);
    const updated = await api.saveSettings(settings);
    setSettings(updated);
    const res = await api.supabaseStatus();
    setSupabaseConnected(res.connected);
    if (res.connected) {
      setSupabaseTestMsg("Kết nối kho lưu trữ trực tuyến hợp lệ · Sẵn sàng đồng bộ thẻ nhớ lên điện thoại.");
    } else {
      setSupabaseTestMsg(res.error || "Chưa kết nối được kho lưu trữ trực tuyến.");
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Page Header */}
      <section
        onPointerMove={handleGlowPointerMove}
        className="neon-hero-panel glow-surface rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
      >
        <div className="relative z-10 flex items-center gap-gutter-md">
          <div className="animate-ornament w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-light-primary/15 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/40 flex items-center justify-center text-light-primary dark:text-dark-primary shadow-md shrink-0">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              tune
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <h1 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface text-balance">
              Cài đặt Trợ lý dịch &amp; Thẻ nhớ
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
              Chọn trợ lý gợi ý và chấm điểm bản dịch, kết nối ứng dụng thẻ nhớ trên máy tính và đồng bộ về điện thoại.
            </p>
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-primary dark:text-dark-primary">
            <span className="pulse-dot w-2 h-2 rounded-full bg-light-primary dark:bg-dark-primary" />
            <span>Cài đặt sẵn sàng</span>
          </span>
        </div>
      </section>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="flex flex-col gap-gutter-lg">
        {/* 1. Chọn Trợ lý dịch & Chấm bài */}
        <section
          onPointerMove={handleGlowPointerMove}
          style={{ animationDelay: "30ms" }}
          className="stagger-item glow-surface neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col gap-gutter-md"
        >
          <header className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
            <div className="flex items-center gap-2">
              <span
                className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                psychology
              </span>
              <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                1. Chọn Trợ lý dịch &amp; Chấm bài
              </h2>
            </div>
            <span className="px-3 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm text-light-tertiary dark:text-dark-tertiary">
              Bước 1 gợi ý nhanh · Bước 2 sửa kỹ
            </span>
          </header>

          {/* Provider Selection (3 Cards) */}
          <div className="relative z-10 flex flex-col gap-2">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Dịch vụ trợ lý thông minh
            </span>
            <div
              className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch"
              role="radiogroup"
              aria-label="Chọn dịch vụ trợ lý"
            >
              {PROVIDER_CARDS.map((p) => {
                const isSelected = settings.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={(e) => {
                      spawnNeonRipple(e);
                      handleProviderChange(p.id);
                    }}
                    className={`ripple-host h-full text-left rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col justify-between gap-1.5 transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 ${
                      isSelected ? "provider-card-active" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-headline text-label-lg text-light-on-surface dark:text-dark-on-surface">
                        {p.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                          isSelected
                            ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                            : "bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        }`}
                      >
                        {p.badge}
                      </span>
                    </div>
                    <span className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant text-pretty">
                      {p.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model Inputs */}
          <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="step1-model"
                className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Chế độ Bước 1 (gợi ý từ vựng &amp; ngữ pháp)
              </label>
              <input
                id="step1-model"
                type="text"
                value={settings.step1_model}
                onChange={(e) => setSettings({ ...settings, step1_model: e.target.value })}
                className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="step2-model"
                className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
              >
                Chế độ Bước 2 (chấm điểm &amp; sửa bài chi tiết)
              </label>
              <input
                id="step2-model"
                type="text"
                value={settings.step2_model}
                onChange={(e) => setSettings({ ...settings, step2_model: e.target.value })}
                className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </div>
          </div>

          {/* Secret Key with Reveal + Sample Mode Notice */}
          <div className="relative z-10 xmas-bright-box rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="api-key"
                className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface"
              >
                Mã kết nối riêng (lưu an toàn trên máy của bạn)
              </label>
              <span className="font-label text-label-sm text-light-tertiary dark:text-dark-tertiary">
                Để trống nếu muốn dùng thử ngay với bài mẫu có sẵn
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="api-key"
                type={showApiKey ? "text" : "password"}
                placeholder="Dán mã kết nối của bạn hoặc để trống để dùng thử..."
                value={settings.api_key}
                onChange={(e) => setSettings({ ...settings, api_key: e.target.value })}
                className="flex-1 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
              <button
                type="button"
                aria-label={showApiKey ? "Ẩn mã kết nối" : "Hiện mã kết nối"}
                onClick={(e) => {
                  spawnNeonRipple(e);
                  setShowApiKey((prev) => !prev);
                }}
                className="ripple-host inline-flex items-center justify-center w-10 h-10 rounded-md bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 shrink-0"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {showApiKey ? "visibility_off" : "visibility"}
                </span>
              </button>
            </div>
          </div>
        </section>

        {/* Two-Column Integration Grid: Anki (Left) + Mobile Sync (Right) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-lg items-stretch">
          {/* 2. Kết nối ứng dụng thẻ nhớ Anki */}
          <section
            onPointerMove={handleGlowPointerMove}
            style={{ animationDelay: "80ms" }}
            className="lg:col-span-5 stagger-item glow-surface neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md"
          >
            <div className="relative z-10 flex flex-col gap-gutter-md">
              <header className="flex flex-wrap items-center justify-between gap-2 pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                    aria-hidden="true"
                  >
                    style
                  </span>
                  <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    2. Ứng dụng thẻ nhớ Anki
                  </h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm ${
                    ankiConnected === true
                      ? "text-light-primary dark:text-dark-primary"
                      : ankiConnected === false
                        ? "text-light-tertiary dark:text-dark-tertiary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {ankiConnected === true && (
                    <span className="pulse-dot w-2 h-2 rounded-full bg-light-primary dark:bg-dark-primary" />
                  )}
                  <span>
                    {ankiConnected === true
                      ? "Đã kết nối"
                      : ankiConnected === false
                        ? "Chưa kết nối"
                        : "Máy tính"}
                  </span>
                </span>
              </header>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="anki-url"
                  className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Địa chỉ kết nối trên máy tính
                </label>
                <input
                  id="anki-url"
                  type="url"
                  value={settings.anki_url}
                  onChange={(e) => setSettings({ ...settings, anki_url: e.target.value })}
                  className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="anki-deck"
                  className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Tên bộ thẻ ôn tập
                </label>
                <input
                  id="anki-deck"
                  type="text"
                  value={settings.anki_deck}
                  onChange={(e) => setSettings({ ...settings, anki_deck: e.target.value })}
                  className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </div>
            </div>

            <div className="relative z-10 flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
              <button
                type="button"
                onClick={(e) => {
                  spawnNeonRipple(e);
                  handleTestAnki();
                }}
                className="ripple-host inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-lg transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95"
              >
                <span
                  className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary"
                  aria-hidden="true"
                >
                  cable
                </span>
                <span>Kiểm tra kết nối Anki</span>
              </button>
              {ankiTestMsg && (
                <p
                  className={`font-body text-body-md text-pretty ${
                    ankiConnected
                      ? "text-light-primary dark:text-dark-primary"
                      : "text-light-tertiary dark:text-dark-tertiary"
                  }`}
                >
                  {ankiTestMsg}
                </p>
              )}
            </div>
          </section>

          {/* 3. Đồng bộ thẻ nhớ lên điện thoại */}
          <section
            onPointerMove={handleGlowPointerMove}
            style={{ animationDelay: "130ms" }}
            className="lg:col-span-7 stagger-item glow-surface neon-glass-card rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col justify-between gap-gutter-md"
          >
            <div className="relative z-10 flex flex-col gap-gutter-md">
              <header className="flex flex-wrap items-center justify-between gap-2 pb-gutter-sm border-b border-light-outline-variant dark:border-dark-outline-variant">
                <div className="flex items-center gap-2">
                  <span
                    className="material-symbols-outlined text-title-lg text-light-tertiary dark:text-dark-tertiary"
                    style={{ fontVariationSettings: "'FILL' 1" }}
                    aria-hidden="true"
                  >
                    cloud_sync
                  </span>
                  <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    3. Đồng bộ thẻ nhớ lên điện thoại
                  </h2>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm ${
                    supabaseConnected === true
                      ? "text-light-primary dark:text-dark-primary"
                      : supabaseConnected === false
                        ? "text-light-tertiary dark:text-dark-tertiary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {supabaseConnected === true && (
                    <span className="pulse-dot w-2 h-2 rounded-full bg-light-primary dark:bg-dark-primary" />
                  )}
                  <span>
                    {supabaseConnected === true
                      ? "Đã kết nối"
                      : supabaseConnected === false
                        ? "Chưa kết nối"
                        : "Trực tuyến"}
                  </span>
                </span>
              </header>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="supabase-url"
                  className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Đường dẫn kho lưu trữ trực tuyến
                </label>
                <input
                  id="supabase-url"
                  type="url"
                  placeholder="https://your-project.supabase.co"
                  value={settings.supabase_url ?? ""}
                  onChange={(e) => setSettings({ ...settings, supabase_url: e.target.value })}
                  className="rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="supabase-key"
                  className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                >
                  Mã truy cập kho lưu trữ
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="supabase-key"
                    type={showSupabaseKey ? "text" : "password"}
                    placeholder="sb_publishable_... hoặc eyJ..."
                    value={settings.supabase_key ?? ""}
                    onChange={(e) => setSettings({ ...settings, supabase_key: e.target.value })}
                    className="flex-1 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant px-3 py-2 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
                  />
                  <button
                    type="button"
                    aria-label={showSupabaseKey ? "Ẩn mã truy cập" : "Hiện mã truy cập"}
                    onClick={(e) => {
                      spawnNeonRipple(e);
                      setShowSupabaseKey((v) => !v);
                    }}
                    className="ripple-host inline-flex items-center justify-center w-10 h-10 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95 shrink-0"
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      {showSupabaseKey ? "visibility_off" : "visibility"}
                    </span>
                  </button>
                </div>
              </div>

              {/* Collapsible Setup Guide Panel */}
              {showSupabaseSql && (
                <div className="rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant dark:border-dark-outline-variant p-gutter-md flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
                      Đoạn lệnh tạo bảng lưu thẻ trên kho trực tuyến
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        spawnNeonRipple(e);
                        navigator.clipboard.writeText(SUPABASE_SQL);
                        setCopiedSql(true);
                        window.setTimeout(() => setCopiedSql(false), 2000);
                      }}
                      className="ripple-host inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95"
                    >
                      <span className="material-symbols-outlined text-label-sm" aria-hidden="true">
                        content_copy
                      </span>
                      <span>{copiedSql ? "Đã chép!" : "Sao chép"}</span>
                    </button>
                  </div>
                  <pre className="overflow-x-auto font-mono text-mono-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                    {SUPABASE_SQL}
                  </pre>
                </div>
              )}
            </div>

            <div className="relative z-10 flex flex-col gap-gutter-sm pt-gutter-sm border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnNeonRipple(e);
                    handleTestSupabase();
                  }}
                  className="ripple-host neon-amber-btn inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md font-label text-label-lg"
                >
                  <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                    verified_user
                  </span>
                  <span>Lưu &amp; Kiểm tra đồng bộ</span>
                </button>
                <button
                  type="button"
                  aria-expanded={showSupabaseSql}
                  onClick={(e) => {
                    spawnNeonRipple(e);
                    setShowSupabaseSql((v) => !v);
                  }}
                  className="ripple-host inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-lg transition-transform duration-state-change hover:-translate-y-0.5 active:scale-95"
                >
                  <span
                    className="material-symbols-outlined text-title-lg text-light-tertiary dark:text-dark-tertiary"
                    aria-hidden="true"
                  >
                    code
                  </span>
                  <span>
                    {showSupabaseSql ? "Ẩn hướng dẫn tạo bảng" : "Xem hướng dẫn tạo bảng"}
                  </span>
                </button>
              </div>
              {supabaseTestMsg && (
                <p
                  className={`font-body text-body-md text-pretty ${
                    supabaseConnected
                      ? "text-light-primary dark:text-dark-primary"
                      : "text-light-tertiary dark:text-dark-tertiary"
                  }`}
                >
                  {supabaseTestMsg}
                </p>
              )}
            </div>
          </section>
        </div>

        {/* 4. Hành động lưu */}
        <section
          style={{ animationDelay: "170ms" }}
          className="stagger-item xmas-bright-box rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-gutter-lg shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
        >
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary"
              style={{ fontVariationSettings: "'FILL' 1" }}
              aria-hidden="true"
            >
              check_circle
            </span>
            <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface text-pretty">
              {savedMsg || "Mọi thay đổi được lưu an toàn ngay trên máy của bạn."}
            </p>
          </div>
          <button
            type="submit"
            onClick={spawnNeonRipple}
            className="ripple-host neon-gradient-btn inline-flex items-center justify-center gap-1.5 px-6 py-3 rounded-md font-label text-label-lg shrink-0"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              save
            </span>
            <span>Lưu cài đặt</span>
          </button>
        </section>
      </form>
    </div>
  );
}
