import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { TranslateResponse, TranslateVocabItem } from "../types";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/tts";

type LangCode = "en" | "vi";

interface HistoryEntry {
  id: string;
  sourceLang: LangCode;
  targetLang: LangCode;
  tone: string;
  sourceText: string;
  translatedText: string;
  nuanceNote: string;
  keyVocab: TranslateVocabItem[];
  createdAt: string;
}

const TONES = ["Tự nhiên", "Giao tiếp", "Trang trọng", "Học thuật"] as const;
const MAX_CHARS = 3000;
const HISTORY_STORAGE_KEY = "dt_translate_history";
const SOURCE_LANG_STORAGE_KEY = "dt_translate_source_lang";
const TONE_STORAGE_KEY = "dt_translate_tone";

function loadInitialSourceLang(): LangCode {
  try {
    return localStorage.getItem(SOURCE_LANG_STORAGE_KEY) === "vi" ? "vi" : "en";
  } catch {
    return "en";
  }
}

function loadInitialTone(): string {
  try {
    const saved = localStorage.getItem(TONE_STORAGE_KEY);
    return saved && (TONES as readonly string[]).includes(saved) ? saved : "Tự nhiên";
  } catch {
    return "Tự nhiên";
  }
}

function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function speakAnyLang(text: string, lang: LangCode) {
  if (!text.trim() || !isTtsSupported()) return;
  if (lang === "en") {
    speakText(text, { lang: "en-US" });
    return;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.trim());
  utterance.lang = "vi-VN";
  const voices = window.speechSynthesis.getVoices();
  const viVoice = voices.find((v) => v.lang.toLowerCase().startsWith("vi"));
  if (viVoice) {
    utterance.voice = viVoice;
  }
  window.speechSynthesis.speak(utterance);
}

export function TranslatePage() {
  const [sourceLang, setSourceLang] = useState<LangCode>(loadInitialSourceLang);
  const [tone, setTone] = useState<string>(loadInitialTone);
  const [sourceText, setSourceText] = useState<string>("");
  const [result, setResult] = useState<TranslateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [savedMainCard, setSavedMainCard] = useState(false);
  const [savedVocabKeys, setSavedVocabKeys] = useState<Record<string, boolean>>({});
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);
  const [showAllHistory, setShowAllHistory] = useState(false);

  const targetLang: LangCode = sourceLang === "en" ? "vi" : "en";
  const sourceLabel = sourceLang === "en" ? "Tiếng Anh" : "Tiếng Việt";
  const targetLabel = targetLang === "en" ? "Tiếng Anh" : "Tiếng Việt";

  useEffect(() => {
    try {
      localStorage.setItem(SOURCE_LANG_STORAGE_KEY, sourceLang);
    } catch {
      // Ignore storage quota errors
    }
  }, [sourceLang]);

  useEffect(() => {
    try {
      localStorage.setItem(TONE_STORAGE_KEY, tone);
    } catch {
      // Ignore storage quota errors
    }
  }, [tone]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 12)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  const handleTranslate = async (overrideText?: string, overrideSource?: LangCode, overrideTone?: string) => {
    const textToTranslate = (overrideText ?? sourceText).trim();
    const activeSource = overrideSource ?? sourceLang;
    const activeTarget: LangCode = activeSource === "en" ? "vi" : "en";
    const activeTone = overrideTone ?? tone;

    if (!textToTranslate) {
      setError("Vui lòng nhập văn bản cần dịch.");
      return;
    }

    setLoading(true);
    setError(null);
    setSavedMainCard(false);
    setSavedVocabKeys({});

    try {
      const data = await api.translate({
        text: textToTranslate,
        source_lang: activeSource,
        target_lang: activeTarget,
        tone: activeTone,
      });
      setResult(data);

      if (!data.offline && data.translated_text) {
        const entry: HistoryEntry = {
          id: `${Date.now()}`,
          sourceLang: activeSource,
          targetLang: activeTarget,
          tone: activeTone,
          sourceText: textToTranslate,
          translatedText: data.translated_text,
          nuanceNote: data.nuance_note,
          keyVocab: data.key_vocab ?? [],
          createdAt: new Date().toISOString(),
        };
        setHistory((prev) => [entry, ...prev.filter((h) => h.sourceText !== textToTranslate)].slice(0, 12));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể dịch văn bản lúc này.");
    } finally {
      setLoading(false);
    }
  };

  const handleSwapLanguages = () => {
    const nextSource: LangCode = sourceLang === "en" ? "vi" : "en";
    const previousTranslated = result?.translated_text && !result.offline ? result.translated_text : "";
    setSourceLang(nextSource);
    if (previousTranslated) {
      setSourceText(previousTranslated);
      setResult(null);
      setSavedMainCard(false);
    }
  };

  const handlePaste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip) {
        setSourceText(clip.slice(0, MAX_CHARS));
        setError(null);
      }
    } catch {
      setError("Trình duyệt không cho phép đọc clipboard tự động. Hãy nhấn Ctrl+V vào ô nhập.");
    }
  };

  const handleClear = () => {
    setSourceText("");
    setResult(null);
    setError(null);
    setSavedMainCard(false);
    setSavedVocabKeys({});
  };

  const handleCopy = async () => {
    if (!result?.translated_text) return;
    try {
      await navigator.clipboard.writeText(result.translated_text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSaveMainFlashcard = async () => {
    if (!result?.translated_text || !sourceText.trim()) return;
    const frontVi = sourceLang === "vi" ? sourceText.trim() : result.translated_text.trim();
    const backEn = sourceLang === "en" ? sourceText.trim() : result.translated_text.trim();
    try {
      await api.createFlashcard({
        front_vi: frontVi,
        back_en: backEn,
        pos: backEn.split(/\s+/).length <= 3 ? "cụm từ" : "câu",
        note: result.nuance_note || `Dịch nhanh (${tone})`,
      });
      setSavedMainCard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu thẻ nhớ.");
    }
  };

  const handleSaveVocabCard = async (item: TranslateVocabItem) => {
    if (!item.term || !item.meaning_vi) return;
    try {
      const noteParts = [
        item.ipa ? item.ipa : "",
        item.example_en ? `VD: ${item.example_en}` : "",
      ].filter(Boolean);
      await api.createFlashcard({
        front_vi: item.meaning_vi,
        back_en: item.term,
        pos: item.pos || "",
        note: noteParts.join(" "),
      });
      setSavedVocabKeys((prev) => ({ ...prev, [item.term]: true }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu từ vựng.");
    }
  };

  const handleRestoreHistory = (entry: HistoryEntry) => {
    setSourceLang(entry.sourceLang);
    setTone(entry.tone);
    setSourceText(entry.sourceText);
    setResult({
      source_lang: entry.sourceLang,
      target_lang: entry.targetLang,
      tone: entry.tone,
      translated_text: entry.translatedText,
      nuance_note: entry.nuanceNote,
      key_vocab: entry.keyVocab,
      offline: false,
    });
    setError(null);
    setSavedMainCard(false);
    setSavedVocabKeys({});
  };

  const visibleHistory = showAllHistory ? history : history.slice(0, 3);

  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-sm">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-headline text-headline-lg text-light-on-surface dark:text-dark-on-surface">
              Dịch Nhanh (Anh ↔ Việt)
            </h1>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant text-light-tertiary dark:text-dark-tertiary font-label text-label-sm">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                ac_unit
              </span>
              NoelLingo
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Dịch tức thì hai chiều Anh ↔ Việt kèm phân tích từ vựng, phát âm chuẩn và sắc thái ngữ cảnh.
          </p>
        </div>
      </header>

      {/* Controls Bar: Language Direction Selector + Tone/Register Chips */}
      <section
        aria-label="Tùy chỉnh ngôn ngữ và sắc thái"
        className="rounded-2xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/80 dark:border-dark-outline-variant/70 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm"
      >
        {/* Language Direction Selector */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="px-3.5 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant/70 dark:border-dark-outline-variant/70 font-label text-label-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-light-primary dark:bg-dark-primary-container" />
            <span>{sourceLabel}</span>
          </div>

          <button
            type="button"
            onClick={handleSwapLanguages}
            title="Đảo chiều ngôn ngữ"
            aria-label={`Đảo chiều từ ${sourceLabel} sang ${targetLabel}`}
            className="w-9 h-9 rounded-xl bg-light-surface-container dark:bg-dark-surface-container-high hover:bg-light-primary/15 dark:hover:bg-dark-primary/15 border border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary text-light-on-surface dark:text-dark-on-surface hover:text-light-primary dark:hover:text-dark-primary flex items-center justify-center transition-all active:scale-95"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              swap_horiz
            </span>
          </button>

          <div className="px-3.5 py-2 rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container-low border border-light-outline-variant/70 dark:border-dark-outline-variant/70 font-label text-label-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-light-tertiary dark:bg-dark-tertiary" />
            <span>{targetLabel}</span>
          </div>
        </div>

        {/* Tone / Register Chips */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mr-1">
            Sắc thái:
          </span>
          {TONES.map((t) => {
            const active = tone === t;
            return (
              <button
                key={t}
                type="button"
                aria-pressed={active}
                onClick={() => setTone(t)}
                className={`px-3.5 py-1.5 rounded-full font-label text-label-sm border transition-all ${
                  active
                    ? "bg-light-primary/15 dark:bg-dark-primary-container/20 text-light-primary dark:text-dark-primary border-light-primary/50 dark:border-dark-primary-container/60 shadow-sm"
                    : "bg-light-surface-container-low dark:bg-dark-surface-container-low text-light-on-surface-variant dark:text-dark-on-surface-variant border-light-outline-variant/70 dark:border-dark-outline-variant/70 hover:text-light-on-surface dark:hover:text-dark-on-surface"
                }`}
              >
                {t}
              </button>
            );
          })}
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-light-error-container dark:bg-dark-error-container border border-light-error/30 dark:border-dark-error/40 text-light-on-error-container dark:text-dark-on-error-container px-4 py-3 font-label text-label-lg flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            error
          </span>
          <span>{error}</span>
        </div>
      )}

      {/* Dual-Pane Translation Workspace */}
      <section aria-label="Không gian dịch thuật" className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
        {/* Left / Source Text Editor */}
        <div className="rounded-2xl bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/90 backdrop-blur-md border border-light-outline-variant/80 dark:border-dark-outline-variant/70 p-5 flex flex-col justify-between min-h-[280px] focus-within:border-light-primary dark:focus-within:border-dark-primary transition-colors shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Văn bản gốc ({sourceLabel})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handlePaste}
                className="px-2.5 py-1 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high font-label text-label-sm flex items-center gap-1 transition-colors"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  content_paste
                </span>
                <span>Dán</span>
              </button>
              {sourceText && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="px-2.5 py-1 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-secondary dark:hover:text-dark-secondary hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high font-label text-label-sm flex items-center gap-1 transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                    close
                  </span>
                  <span>Xóa</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            value={sourceText}
            onChange={(e) => setSourceText(e.target.value.slice(0, MAX_CHARS))}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                handleTranslate();
              }
            }}
            rows={6}
            placeholder={
              sourceLang === "en"
                ? "Nhập hoặc dán câu/đoạn tiếng Anh cần dịch... (Ctrl+Enter để dịch)"
                : "Nhập hoặc dán câu/đoạn tiếng Việt cần dịch... (Ctrl+Enter để dịch)"
            }
            className="w-full flex-1 bg-transparent border-0 p-0 text-light-on-surface dark:text-dark-on-surface font-body text-body-lg placeholder:text-light-on-surface-variant/50 dark:placeholder:text-dark-on-surface-variant/50 focus:ring-0 resize-none leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-3 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!sourceText.trim() || !isTtsSupported()}
                onClick={() => speakAnyLang(sourceText, sourceLang)}
                title="Nghe phát âm văn bản gốc"
                className="px-3 py-1.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container-high hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-highest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 font-label text-label-sm flex items-center gap-1.5 disabled:opacity-45 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                  volume_up
                </span>
                <span>Nghe</span>
              </button>
              <span className="font-mono text-xs tabular-nums text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {sourceText.length} / {MAX_CHARS}
              </span>
            </div>

            <button
              type="button"
              disabled={loading || !sourceText.trim()}
              onClick={() => handleTranslate()}
              className="neon-gradient-btn px-4 py-2 rounded-xl text-white font-label text-label-lg flex items-center gap-1.5 shadow-sm disabled:opacity-50 active:scale-95 transition-all"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {loading ? "progress_activity" : "translate"}
              </span>
              <span>{loading ? "Đang dịch..." : "Dịch ngay"}</span>
            </button>
          </div>
        </div>

        {/* Right / Translated Result Panel */}
        <div className="relative rounded-2xl bg-light-surface-container-lowest/95 dark:bg-dark-surface-container/90 backdrop-blur-md border border-light-outline-variant/80 dark:border-dark-outline-variant/70 p-5 flex flex-col justify-between min-h-[280px] overflow-hidden shadow-sm">
          <span
            aria-hidden="true"
            className="material-symbols-outlined absolute -top-3 -right-3 text-[88px] text-light-on-surface/[0.04] dark:text-dark-on-surface/[0.04] pointer-events-none select-none"
          >
            ac_unit
          </span>

          <div className="flex items-center justify-between gap-2 mb-3 relative z-10">
            <span className="font-label text-label-sm text-light-primary dark:text-dark-primary">
              Bản dịch ({targetLabel})
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-light-primary/10 dark:bg-dark-primary-container/20 text-light-primary dark:text-dark-primary font-label text-label-sm border border-light-primary/25 dark:border-dark-primary-container/30">
              {result?.tone || tone}
            </span>
          </div>

          <div className="flex-1 text-light-on-surface dark:text-dark-on-surface font-body text-body-lg leading-relaxed relative z-10 whitespace-pre-wrap">
            {loading ? (
              <div className="flex flex-col gap-2.5 py-2 animate-pulse">
                <div className="h-4 w-5/6 rounded bg-light-surface-container dark:bg-dark-surface-container-high" />
                <div className="h-4 w-4/6 rounded bg-light-surface-container dark:bg-dark-surface-container-high" />
                <div className="h-4 w-3/6 rounded bg-light-surface-container dark:bg-dark-surface-container-high" />
              </div>
            ) : result?.translated_text ? (
              result.translated_text
            ) : (
              <span className="text-light-on-surface-variant/60 dark:text-dark-on-surface-variant/60">
                Bản dịch sẽ hiển thị tại đây sau khi bạn nhấn &ldquo;Dịch ngay&rdquo; hoặc Ctrl+Enter.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 mt-3 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 relative z-10">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!result?.translated_text}
                onClick={handleCopy}
                className="px-3 py-1.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container-high hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-highest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 font-label text-label-sm flex items-center gap-1.5 disabled:opacity-45 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                  {copied ? "check" : "content_copy"}
                </span>
                <span>{copied ? "Đã chép" : "Sao chép"}</span>
              </button>

              <button
                type="button"
                disabled={!result?.translated_text || !isTtsSupported()}
                onClick={() => result?.translated_text && speakAnyLang(result.translated_text, targetLang)}
                className="px-3 py-1.5 rounded-xl bg-light-surface-container dark:bg-dark-surface-container-high hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-highest text-light-on-surface dark:text-dark-on-surface border border-light-outline-variant/70 dark:border-dark-outline-variant/70 font-label text-label-sm flex items-center gap-1.5 disabled:opacity-45 transition-colors"
              >
                <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                  volume_up
                </span>
                <span>Nghe</span>
              </button>
            </div>

            <button
              type="button"
              disabled={!result?.translated_text || result.offline || savedMainCard}
              onClick={handleSaveMainFlashcard}
              className={`px-3.5 py-1.5 rounded-xl font-label text-label-lg flex items-center gap-1.5 transition-all disabled:opacity-50 ${
                savedMainCard
                  ? "bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary border border-light-primary/40 dark:border-dark-primary/40"
                  : "neon-gradient-btn text-white shadow-sm active:scale-95"
              }`}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {savedMainCard ? "bookmark_added" : "bookmark_add"}
              </span>
              <span>{savedMainCard ? "Đã lưu thẻ" : "Lưu vào thẻ nhớ"}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Learner Insights Section */}
      <section aria-label="Phân tích cho người học" className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-md">
        {/* Key Vocabulary & Phrases (7 cols) */}
        <div className="lg:col-span-7 rounded-2xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/80 dark:border-dark-outline-variant/70 p-5 flex flex-col gap-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-light-primary dark:text-dark-primary" aria-hidden="true">
                auto_awesome
              </span>
              <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Từ vựng &amp; Cụm từ nổi bật
              </h2>
            </div>
            {result?.key_vocab?.length ? (
              <span className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                {result.key_vocab.length} mục được trích xuất
              </span>
            ) : null}
          </div>

          {result?.key_vocab && result.key_vocab.length > 0 ? (
            <div className="flex flex-col gap-2.5">
              {result.key_vocab.map((item) => {
                const isSaved = Boolean(savedVocabKeys[item.term]);
                return (
                  <div
                    key={item.term}
                    className="flex items-start justify-between gap-3 p-3.5 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant/60 transition-colors"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                          {item.term}
                        </span>
                        {item.ipa && (
                          <span className="font-mono text-xs text-light-primary dark:text-dark-primary">
                            {item.ipa}
                          </span>
                        )}
                        {item.pos && (
                          <span className="px-2 py-0.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container-highest text-light-on-surface-variant dark:text-dark-on-surface-variant font-body text-body-sm">
                            {item.pos}
                          </span>
                        )}
                      </div>
                      <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {item.meaning_vi}
                      </p>
                      {item.example_en && (
                        <p className="font-body text-body-sm italic text-light-on-surface-variant/80 dark:text-dark-on-surface-variant/80">
                          VD: {item.example_en}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isTtsSupported() && (
                        <button
                          type="button"
                          onClick={() => speakAnyLang(item.term, "en")}
                          title={`Nghe phát âm "${item.term}"`}
                          className="w-8 h-8 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high hover:text-light-primary dark:hover:text-dark-primary text-light-on-surface-variant dark:text-dark-on-surface-variant flex items-center justify-center transition-colors"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            volume_up
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isSaved}
                        onClick={() => handleSaveVocabCard(item)}
                        title={isSaved ? "Đã lưu vào thẻ nhớ" : "Lưu từ vựng vào thẻ nhớ"}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                          isSaved
                            ? "bg-light-primary/20 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary"
                            : "bg-light-surface-container dark:bg-dark-surface-container-high hover:bg-light-primary/15 dark:hover:bg-dark-primary/20 text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary"
                        }`}
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                          {isSaved ? "check" : "add"}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="font-body text-body-md text-light-on-surface-variant/75 dark:text-dark-on-surface-variant/75 py-4">
              Khi bạn dịch một câu hoặc đoạn văn, các từ vựng và cụm từ đắt giá kèm phiên âm IPA sẽ tự động xuất hiện ở đây để bạn lưu nhanh thành thẻ nhớ.
            </p>
          )}
        </div>

        {/* Right Column: Usage Nuance Note + Recent History (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-md">
          {/* Ghi chú ngữ cảnh & Sắc thái */}
          <div className="rounded-2xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/80 dark:border-dark-outline-variant/70 p-5 flex flex-col gap-2 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[20px] text-light-tertiary dark:text-dark-tertiary" aria-hidden="true">
                lightbulb
              </span>
              <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Ghi chú ngữ cảnh &amp; Sắc thái
              </h2>
            </div>
            <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
              {result?.nuance_note ||
                "Chọn sắc thái phù hợp (Tự nhiên, Giao tiếp, Trang trọng, Học thuật) để nhận gợi ý diễn đạt chuẩn xác theo từng ngữ cảnh."}
            </p>
          </div>

          {/* Lịch sử dịch gần đây */}
          <div className="rounded-2xl bg-light-surface-container-lowest/90 dark:bg-dark-surface-container/80 backdrop-blur-md border border-light-outline-variant/80 dark:border-dark-outline-variant/70 p-5 flex flex-col gap-2.5 flex-1 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-hidden="true">
                  history
                </span>
                <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Lịch sử dịch gần đây
                </h2>
              </div>
              {history.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllHistory((v) => !v)}
                  className="font-label text-label-sm text-light-primary dark:text-dark-primary hover:underline"
                >
                  {showAllHistory ? "Thu gọn" : "Xem tất cả"}
                </button>
              )}
            </div>

            {visibleHistory.length > 0 ? (
              <div className="flex flex-col gap-2">
                {visibleHistory.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handleRestoreHistory(entry)}
                    className="text-left p-3 rounded-xl bg-light-surface-container-low/80 dark:bg-dark-surface-container-low/80 hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high border border-light-outline-variant/60 dark:border-dark-outline-variant/60 transition-colors"
                  >
                    <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface truncate">
                      {entry.sourceText}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {entry.translatedText}
                    </p>
                  </button>
                ))}
              </div>
            ) : (
              <p className="font-body text-body-sm text-light-on-surface-variant/75 dark:text-dark-on-surface-variant/75 py-2">
                Chưa có lịch sử dịch nào.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
