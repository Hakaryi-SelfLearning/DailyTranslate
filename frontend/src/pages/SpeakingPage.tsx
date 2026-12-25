import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import { api } from "../api/client";
import {
  AiSpeakingRobot,
  type RobotSpeakingState,
} from "../components/AiSpeakingRobot";
import type {
  SpeakingEvaluation,
  SpeakingKeyPhrase,
  SpeakingSession,
} from "../types";
import { isTtsSupported, speakText, stopSpeaking } from "../utils/tts";

interface SpeakingPageProps {
  onRefreshStreak: () => Promise<void>;
}

const TOPIC_PRESETS: Array<{ title: string; subtitle: string; icon: string }> = [
  {
    title: "Giao tiếp hằng ngày",
    subtitle: "Cà phê, thói quen, cuối tuần, kế hoạch cá nhân",
    icon: "forum",
  },
  {
    title: "Phỏng vấn công việc",
    subtitle: "Giới thiệu bản thân, điểm mạnh, tình huống làm việc",
    icon: "work",
  },
  {
    title: "Du lịch & Ẩm thực",
    subtitle: "Đặt phòng, hỏi đường, gọi món, kể chuyến đi",
    icon: "flight_takeoff",
  },
  {
    title: "IELTS Speaking",
    subtitle: "Luyện trả lời mở rộng, bày tỏ quan điểm logic",
    icon: "school",
  },
  {
    title: "Tán gẫu tự do",
    subtitle: "Phim ảnh, âm nhạc, công nghệ, ý tưởng ngẫu nhiên",
    icon: "celebration",
  },
];

const LEVELS: Array<{ id: "A2-B1" | "B2" | "C1"; label: string; hint: string }> = [
  { id: "A2-B1", label: "A2–B1", hint: "Từ vựng gần gũi, dễ nói" },
  { id: "B2", label: "B2", hint: "Tự nhiên, có idiom vừa phải" },
  { id: "C1", label: "C1", hint: "Nâng cao, diễn đạt sắc bén" },
];

const EVAL_INTERVALS = [
  { value: 3, label: "3 câu", hint: "Nhanh gọn" },
  { value: 5, label: "5 câu", hint: "Tiêu chuẩn" },
  { value: 7, label: "7 câu", hint: "Trò chuyện sâu" },
] as const;

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: any) => void) | null;
  onerror: ((ev: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, any>;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function SpeakingPage({ onRefreshStreak }: SpeakingPageProps) {
  const reduced = useReducedMotion();
  const speechSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const ttsSupported = useMemo(() => isTtsSupported(), []);

  const [sessions, setSessions] = useState<SpeakingSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [activeSession, setActiveSession] = useState<SpeakingSession | null>(null);

  const [selectedTopic, setSelectedTopic] = useState<string>(TOPIC_PRESETS[0].title);
  const [customTopic, setCustomTopic] = useState<string>("");
  const [level, setLevel] = useState<"A2-B1" | "B2" | "C1">("A2-B1");
  const [evalInterval, setEvalInterval] = useState<3 | 5 | 7>(3);
  const [accent, setAccent] = useState<"en-US" | "en-GB">("en-US");
  const [speechRate, setSpeechRate] = useState<number>(1.0);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(true);
  const [showHints, setShowHints] = useState<boolean>(false);

  const [inputText, setInputText] = useState<string>("");
  const [interimText, setInterimText] = useState<string>("");
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [savedPhrases, setSavedPhrases] = useState<Set<string>>(() => new Set());

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const fetchSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const list = await api.listSpeakingSessions();
      setSessions(list);
    } catch {
      // Ignore silent history load errors
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  useEffect(() => {
    fetchSessions();
    return () => {
      recognitionRef.current?.abort();
      stopSpeaking();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [fetchSessions]);

  useEffect(() => {
    if (activeSession) {
      bottomRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "end" });
    }
  }, [activeSession?.messages.length, activeSession?.evaluations.length, isSending, reduced]);

  const speakAiReply = useCallback(
    (text: string) => {
      if (!ttsSupported || !text.trim()) return;
      stopSpeaking();
      speakText(text, {
        lang: accent,
        rate: speechRate,
        onStart: () => setIsAiSpeaking(true),
        onEnd: () => setIsAiSpeaking(false),
      });
    },
    [accent, speechRate, ttsSupported]
  );

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors
    }
    setIsListening(false);
    setInterimText("");
  }, []);

  const handleToggleMic = () => {
    setErrorMsg(null);
    if (isListening) {
      stopListening();
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorMsg("Trình duyệt chưa hỗ trợ nhận diện giọng nói. Bạn có thể gõ chữ ở ô bên dưới nhé!");
      return;
    }
    stopSpeaking();
    setIsAiSpeaking(false);

    const rec = new Ctor();
    rec.lang = accent;
    rec.interimResults = true;
    rec.continuous = true;

    let finalAccum = inputText.trim() ? `${inputText.trim()} ` : "";
    rec.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalAccum += `${transcript.trim()} `;
        } else {
          interim += transcript;
        }
      }
      setInputText(finalAccum.trimStart());
      setInterimText(interim);
    };
    rec.onerror = (event: any) => {
      if (event?.error === "not-allowed") {
        setErrorMsg("Bạn chưa cấp quyền micro cho trình duyệt. Hãy bật quyền micro hoặc gõ chữ nhé!");
      } else if (event?.error !== "no-speech" && event?.error !== "aborted") {
        setErrorMsg(`Lỗi nhận diện giọng nói (${event?.error}).`);
      }
      setIsListening(false);
      setInterimText("");
    };
    rec.onend = () => {
      setIsListening(false);
      setInterimText("");
    };

    recognitionRef.current = rec;
    try {
      rec.start();
      setIsListening(true);
    } catch {
      setErrorMsg("Không thể khởi động micro. Vui lòng thử lại.");
    }
  };

  const handleStartSession = async () => {
    const finalTopic = customTopic.trim() || selectedTopic;
    setIsStarting(true);
    setErrorMsg(null);
    stopListening();
    stopSpeaking();
    try {
      const created = await api.startSpeakingSession(finalTopic, level, evalInterval);
      setActiveSession(created);
      setSessions((prev) => [created, ...prev.filter((s) => s.id !== created.id)]);
      setInputText("");
      setInterimText("");
      const firstAi = created.messages[0];
      if (firstAi && autoSpeak) {
        speakAiReply(firstAi.text);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể bắt đầu buổi luyện nói.");
    } finally {
      setIsStarting(false);
    }
  };

  const handleSendTurn = async () => {
    if (!activeSession || isSending) return;
    const message = `${inputText} ${interimText}`.replace(/\s+/g, " ").trim();
    if (!message) return;

    stopListening();
    stopSpeaking();
    setIsAiSpeaking(false);
    setIsSending(true);
    setErrorMsg(null);
    setInputText("");
    setInterimText("");

    try {
      const res = await api.sendSpeakingTurn(activeSession.id, message);
      setActiveSession(res.session);
      setSessions((prev) => [
        res.session,
        ...prev.filter((s) => s.id !== res.session.id),
      ]);
      await onRefreshStreak();
      if (res.evaluation) {
        const batchSize = res.evaluation.batch_size || res.session.eval_interval || 3;
        showToast(`Tuyệt vời! AI đã đánh giá xong ${batchSize} câu nói vừa rồi của bạn.`);
      }
      if (autoSpeak && res.ai_message?.text) {
        speakAiReply(res.ai_message.text);
      }
    } catch (err) {
      setInputText(message);
      setErrorMsg(err instanceof Error ? err.message : "Không thể gửi câu nói lúc này.");
    } finally {
      setIsSending(false);
    }
  };

  const handleSavePhrase = async (phrase: SpeakingKeyPhrase) => {
    const key = phrase.phrase_en.trim().toLowerCase();
    if (!key || savedPhrases.has(key)) return;
    try {
      await api.createFlashcard({
        lesson_id: null,
        front_vi: phrase.meaning_vi.trim() || phrase.phrase_en.trim(),
        back_en: phrase.phrase_en.trim(),
        pos: "cụm từ",
        note: phrase.example_en ? `Ví dụ: ${phrase.example_en.trim()}` : "",
      });
      setSavedPhrases((prev) => new Set(prev).add(key));
      showToast(`Đã lưu “${phrase.phrase_en}” vào Thẻ Nhớ!`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể lưu thẻ nhớ.");
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    try {
      await api.deleteSpeakingSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      if (activeSession?.id === sessionId) {
        stopSpeaking();
        stopListening();
        setActiveSession(null);
      }
      showToast("Đã xóa buổi luyện nói.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Không thể xóa buổi luyện nói.");
    }
  };

  const robotState: RobotSpeakingState = isStarting || isSending
    ? "thinking"
    : isAiSpeaking
      ? "speaking"
      : isListening
        ? "listening"
        : "idle";

  const activeEvalInterval = activeSession?.eval_interval || 3;
  const turnsInBatch = activeSession ? activeSession.turns_count % activeEvalInterval : 0;

  const statusLabel =
    robotState === "listening"
      ? "Đang lắng nghe bạn nói..."
      : robotState === "thinking"
        ? activeSession && (activeSession.turns_count + 1) % activeEvalInterval === 0 && isSending
          ? `AI đang trả lời & chấm ${activeEvalInterval} câu vừa nói...`
          : "AI đang suy nghĩ câu trả lời..."
        : robotState === "speaking"
          ? "AI đang nói..."
          : "Sẵn sàng! Bấm micro để nói";

  const evalByMsgId = useMemo(() => {
    const map = new Map<string, SpeakingEvaluation>();
    if (!activeSession) return map;
    for (const ev of activeSession.evaluations) {
      map.set(ev.after_message_id, ev);
    }
    return map;
  }, [activeSession]);

  return (
    <div className="flex flex-col gap-gutter-lg">
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary px-4 py-3 font-label text-label-sm shadow-lg flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            check_circle
          </span>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
            <span className="material-symbols-outlined text-headline-md text-light-primary dark:text-dark-primary" aria-hidden="true">
              record_voice_over
            </span>
            <span>Luyện Nói Tiếng Anh cùng AI</span>
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Hội thoại trực tiếp với bé Robot AI — tự chọn độ dài lượt trò chuyện (<strong>3, 5 hoặc 7 câu</strong>) để nhận bảng đánh giá chi tiết &amp; gợi ý nâng cấp câu.
          </p>
        </div>

        {activeSession && (
          <button
            type="button"
            onClick={() => {
              stopSpeaking();
              stopListening();
              setActiveSession(null);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-sm hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high transition"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add_comment
            </span>
            <span>Đổi chủ đề / Buổi mới</span>
          </button>
        )}
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container px-4 py-3 font-label text-label-sm flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            error
          </span>
          <span>{errorMsg}</span>
        </div>
      )}

      {!activeSession ? (
        /* Setup / Topic Picker View */
        <div className="flex flex-col gap-gutter-lg">
          <section className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg shadow-sm flex flex-col gap-gutter-lg">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <AiSpeakingRobot state={isStarting ? "thinking" : "idle"} reduced={Boolean(reduced)} />
              <div className="flex-1 text-center sm:text-left flex flex-col gap-2">
                <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface">
                  Xin chào! Hôm nay mình nói chuyện về chủ đề gì nhé?
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Chọn chủ đề, độ dài lượt trò chuyện (3 / 5 / 7 câu) và bắt đầu nói ngay. Robot sẽ trò chuyện bằng giọng tiếng Anh và chấm điểm chi tiết cuối mỗi lượt!
                </p>
                {!speechSupported && (
                  <p className="font-label text-label-sm text-amber-600 dark:text-amber-400">
                    Lưu ý: trình duyệt hiện tại chưa hỗ trợ Web Speech API (khuyên dùng Chrome/Edge để bấm mic nói trực tiếp). Bạn vẫn có thể gõ chữ bình thường!
                  </p>
                )}
              </div>
            </div>

            {/* Topic presets */}
            <div className="flex flex-col gap-2.5">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant font-semibold">
                1. Chọn chủ đề hội thoại
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {TOPIC_PRESETS.map((preset) => {
                  const active = !customTopic.trim() && selectedTopic === preset.title;
                  return (
                    <button
                      key={preset.title}
                      type="button"
                      onClick={() => {
                        setSelectedTopic(preset.title);
                        setCustomTopic("");
                      }}
                      className={`text-left rounded-xl border p-3.5 transition flex items-start gap-3 ${
                        active
                          ? "border-light-primary dark:border-dark-primary bg-light-primary-container/40 dark:bg-dark-primary-container/40 shadow-sm"
                          : "border-light-outline-variant dark:border-dark-outline-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-title-lg mt-0.5 ${
                          active
                            ? "text-light-primary dark:text-dark-primary"
                            : "text-light-on-surface-variant dark:text-dark-on-surface-variant"
                        }`}
                        aria-hidden="true"
                      >
                        {preset.icon}
                      </span>
                      <div className="flex flex-col gap-0.5 min-w-0">
                        <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface font-semibold">
                          {preset.title}
                        </span>
                        <span className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {preset.subtitle}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={customTopic}
                onChange={(e) => setCustomTopic(e.target.value)}
                placeholder="Hoặc tự nhập chủ đề riêng (vd: Gọi món ở nhà hàng Ý, Thuyết trình dự án AI…)"
                className="w-full rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container-low px-4 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />
            </div>

            {/* Level + Voice settings */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant font-semibold">
                  2. Mức độ tiếng Anh
                </span>
                <div className="flex flex-wrap gap-2">
                  {LEVELS.map((lv) => {
                    const active = level === lv.id;
                    return (
                      <button
                        key={lv.id}
                        type="button"
                        onClick={() => setLevel(lv.id)}
                        title={lv.hint}
                        className={`px-4 py-2 rounded-lg font-label text-label-sm border transition ${
                          active
                            ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent font-semibold"
                            : "border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                        }`}
                      >
                        {lv.label} · {lv.hint}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant font-semibold">
                  3. Giọng đọc AI
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(["en-US", "en-GB"] as const).map((acc) => (
                    <button
                      key={acc}
                      type="button"
                      onClick={() => setAccent(acc)}
                      className={`px-3 py-1.5 rounded-lg font-label text-label-sm border transition ${
                        accent === acc
                          ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border-light-primary/40 dark:border-dark-primary/40 font-semibold"
                          : "border-light-outline-variant dark:border-dark-outline-variant"
                      }`}
                    >
                      {acc === "en-US" ? "US English" : "UK English"}
                    </button>
                  ))}
                  {[0.85, 1.0, 1.15].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setSpeechRate(r)}
                      className={`px-2.5 py-1.5 rounded-lg font-label text-label-sm border tabular-nums transition ${
                        speechRate === r
                          ? "bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container border-light-primary/40 dark:border-dark-primary/40 font-semibold"
                          : "border-light-outline-variant dark:border-dark-outline-variant"
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Conversation length / evaluation interval */}
            <div className="flex flex-col gap-2">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant font-semibold">
                4. Độ dài trò chuyện trước mỗi lần chấm điểm
              </span>
              <div className="flex flex-wrap gap-2">
                {EVAL_INTERVALS.map((opt) => {
                  const active = evalInterval === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEvalInterval(opt.value)}
                      className={`px-4 py-2 rounded-lg font-label text-label-sm border tabular-nums transition ${
                        active
                          ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary border-transparent font-semibold"
                          : "border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high"
                      }`}
                    >
                      {opt.label} · {opt.hint}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={(e) => setAutoSpeak(e.target.checked)}
                  className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                />
                <span>Tự động đọc thành tiếng khi AI trả lời</span>
              </label>

              <button
                type="button"
                disabled={isStarting}
                onClick={handleStartSession}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg font-semibold shadow-md hover:opacity-95 disabled:opacity-60 transition"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {isStarting ? "hourglass_top" : "mic"}
                </span>
                <span>{isStarting ? "Đang gọi AI..." : "Bắt đầu hội thoại"}</span>
              </button>
            </div>
          </section>

          {/* Saved History */}
          {(loadingSessions || sessions.length > 0) && (
            <section className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-gutter-lg flex flex-col gap-3">
              <h2 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
                <span className="material-symbols-outlined text-title-lg text-light-primary dark:text-dark-primary" aria-hidden="true">
                  history
                </span>
                <span>Các buổi luyện nói gần đây ({sessions.length})</span>
              </h2>
              {loadingSessions ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Đang tải lịch sử…
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sessions.map((s) => {
                    const lastEval = s.evaluations[s.evaluations.length - 1];
                    return (
                      <div
                        key={s.id}
                        className="rounded-xl border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-low/50 dark:bg-dark-surface-container-high/50 p-4 flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => setActiveSession(s)}
                          className="flex-1 text-left min-w-0 flex flex-col gap-1"
                        >
                          <div className="font-label text-label-lg font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                            {s.topic}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-label text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                            <span className="px-2 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container">
                              {s.level}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container">
                              {s.eval_interval || 3} câu/lượt
                            </span>
                            <span>{s.turns_count} câu đã nói</span>
                            <span>· {s.evaluations.length} lượt chấm</span>
                            {lastEval && (
                              <span className="text-light-primary dark:text-dark-primary font-semibold">
                                · TB {Math.round((lastEval.grammar_score + lastEval.vocab_score + lastEval.fluency_score) / 3)}/100
                              </span>
                            )}
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`Xóa buổi ${s.topic}`}
                          onClick={() => handleDeleteSession(s.id)}
                          className="p-2 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error hover:bg-light-error-container/30 transition"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            delete
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        /* Active Speaking Room */
        <div className="flex flex-col gap-gutter-md">
          {/* Robot Stage Card */}
          <section className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row items-center gap-5">
            <AiSpeakingRobot state={robotState} reduced={Boolean(reduced)} />

            <div className="flex-1 w-full flex flex-col gap-3 text-center sm:text-left">
              <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="px-3 py-1 rounded-full bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container font-label text-label-sm font-semibold">
                    {activeSession.topic}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high font-label text-label-sm">
                    {activeSession.level}
                  </span>
                </div>

                <span
                  role="status"
                  aria-live="polite"
                  className={`px-3 py-1 rounded-full font-label text-label-sm font-semibold ${
                    robotState === "listening"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : robotState === "speaking"
                        ? "bg-pink-500/15 text-pink-700 dark:text-pink-300"
                        : robotState === "thinking"
                          ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                          : "bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface-variant dark:text-dark-on-surface-variant"
                  }`}
                >
                  {statusLabel}
                </span>
              </div>

              {/* Evaluation progress indicator */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                  <span>Tiến độ nhận đánh giá AI (mỗi {activeEvalInterval} câu nói)</span>
                  <strong className="text-light-primary dark:text-dark-primary">
                    {turnsInBatch === 0 && activeSession.turns_count > 0
                      ? `${activeEvalInterval}/${activeEvalInterval} — Đã chấm xong!`
                      : `${turnsInBatch}/${activeEvalInterval} câu`}
                  </strong>
                </div>
                <div className="flex gap-1.5">
                  {Array.from({ length: activeEvalInterval }, (_, idx) => idx + 1).map((step) => {
                    const filled =
                      turnsInBatch === 0 && activeSession.turns_count > 0
                        ? true
                        : step <= turnsInBatch;
                    return (
                      <div
                        key={step}
                        className={`flex-1 h-2.5 rounded-full transition-all duration-300 ${
                          filled
                            ? "bg-light-primary dark:bg-dark-primary"
                            : "bg-light-surface-container-highest dark:bg-dark-surface-container-high"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-4 text-label-sm font-label text-light-on-surface-variant dark:text-dark-on-surface-variant">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSpeak}
                    onChange={(e) => setAutoSpeak(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                  />
                  <span>Tự đọc câu AI</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showHints}
                    onChange={(e) => setShowHints(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
                  />
                  <span>Hiện gợi ý nghĩa tiếng Việt</span>
                </label>
                {isAiSpeaking && (
                  <button
                    type="button"
                    onClick={() => {
                      stopSpeaking();
                      setIsAiSpeaking(false);
                    }}
                    className="inline-flex items-center gap-1 text-pink-600 dark:text-pink-400 font-semibold hover:underline"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      stop_circle
                    </span>
                    <span>Dừng đọc</span>
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Conversation Transcript + Inline Evaluation Cards */}
          <section className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 sm:p-5 flex flex-col gap-4 max-h-[520px] overflow-y-auto">
            {activeSession.messages.map((msg) => {
              const isAi = msg.role === "ai";
              const evalCard = evalByMsgId.get(msg.id);
              return (
                <div key={msg.id} className="flex flex-col gap-3">
                  <div className={`flex ${isAi ? "justify-start" : "justify-end"}`}>
                    <div
                      className={`max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3 flex flex-col gap-1.5 shadow-sm ${
                        isAi
                          ? "bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface rounded-tl-sm border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
                          : "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary rounded-tr-sm"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-body text-body-md leading-relaxed">{msg.text}</p>
                        {isAi && ttsSupported && (
                          <button
                            type="button"
                            aria-label="Nghe lại câu AI"
                            onClick={() => speakAiReply(msg.text)}
                            className="shrink-0 p-1 rounded-lg hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container text-light-primary dark:text-dark-primary transition"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              volume_up
                            </span>
                          </button>
                        )}
                      </div>
                      {isAi && showHints && msg.vi_hint && (
                        <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 pt-1.5 italic">
                          {msg.vi_hint}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Full evaluation card after every 3rd user turn */}
                  {evalCard && (
                    <article className="rounded-2xl border-2 border-emerald-500/35 bg-emerald-500/5 dark:bg-emerald-500/10 p-4 sm:p-5 flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
                          <span className="material-symbols-outlined text-title-lg text-emerald-600 dark:text-emerald-400" aria-hidden="true">
                            workspace_premium
                          </span>
                          <span>
                            Đánh giá lượt nói{" "}
                            {Math.max(1, evalCard.after_turn - (evalCard.batch_size || activeEvalInterval) + 1)}–
                            {evalCard.after_turn}
                          </span>
                        </h3>
                        <div className="flex flex-wrap gap-2 font-label text-label-sm tabular-nums">
                          <span className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/60">
                            Ngữ pháp: <strong>{evalCard.grammar_score}</strong>/100
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/60">
                            Từ vựng: <strong>{evalCard.vocab_score}</strong>/100
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/60">
                            Tự nhiên: <strong>{evalCard.fluency_score}</strong>/100
                          </span>
                        </div>
                      </div>

                      {evalCard.summary_vi && (
                        <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
                          {evalCard.summary_vi}
                        </p>
                      )}

                      {evalCard.sentence_feedback.length > 0 && (
                        <div className="flex flex-col gap-2.5">
                          {evalCard.sentence_feedback.map((fb, idx) => (
                            <div
                              key={`${evalCard.id}-fb-${idx}`}
                              className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-3.5 flex flex-col gap-1.5"
                            >
                              <div className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                <strong className="text-light-error dark:text-dark-error">Bạn nói:</strong>{" "}
                                <span className="line-through opacity-85">{fb.user_said}</span>
                              </div>
                              <div className="flex items-start justify-between gap-2 font-body text-body-md text-emerald-700 dark:text-emerald-300 font-medium">
                                <span>
                                  <strong>Gợi ý tự nhiên:</strong> {fb.better_version}
                                </span>
                                {ttsSupported && (
                                  <button
                                    type="button"
                                    aria-label="Nghe câu gợi ý"
                                    onClick={() => speakAiReply(fb.better_version)}
                                    className="shrink-0 p-1 rounded hover:bg-emerald-500/15"
                                  >
                                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                      volume_up
                                    </span>
                                  </button>
                                )}
                              </div>
                              {fb.tip_vi && (
                                <p className="font-body text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                                  💡 {fb.tip_vi}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {evalCard.key_phrases.length > 0 && (
                        <div className="flex flex-col gap-2">
                          <span className="font-label text-label-sm font-semibold text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            Cụm từ hay nên lưu vào Thẻ Nhớ:
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {evalCard.key_phrases.map((kp, idx) => {
                              const saved = savedPhrases.has(kp.phrase_en.trim().toLowerCase());
                              return (
                                <div
                                  key={`${evalCard.id}-kp-${idx}`}
                                  className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-3 flex items-start justify-between gap-2"
                                >
                                  <div className="min-w-0 flex flex-col gap-0.5">
                                    <div className="font-label text-label-lg font-semibold text-light-primary dark:text-dark-primary">
                                      {kp.phrase_en}
                                    </div>
                                    <div className="font-body text-label-sm text-light-on-surface dark:text-dark-on-surface">
                                      {kp.meaning_vi}
                                    </div>
                                    {kp.example_en && (
                                      <div className="font-body text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant italic">
                                        “{kp.example_en}”
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={saved}
                                    onClick={() => handleSavePhrase(kp)}
                                    className={`shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-label text-[12px] font-semibold transition ${
                                      saved
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary hover:opacity-90"
                                    }`}
                                  >
                                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                                      {saved ? "check" : "bookmark_add"}
                                    </span>
                                    <span>{saved ? "Đã lưu" : "Lưu"}</span>
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </article>
                  )}
                </div>
              );
            })}
            <div ref={bottomRef} />
          </section>

          {/* Voice + Text Composer */}
          <section className="rounded-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container p-3.5 sm:p-4 shadow-sm flex flex-col gap-3">
            <div className="flex items-end gap-2.5">
              <button
                type="button"
                disabled={isSending}
                onClick={handleToggleMic}
                aria-label={isListening ? "Dừng ghi âm" : "Bắt đầu nói"}
                className={`shrink-0 w-12 h-12 rounded-2xl flex items-center justify-center font-label shadow-md transition ${
                  isListening
                    ? "bg-emerald-500 text-white animate-pulse"
                    : "bg-pink-500 hover:bg-pink-600 text-white"
                } disabled:opacity-50`}
              >
                <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                  {isListening ? "stop" : "mic"}
                </span>
              </button>

              <textarea
                rows={2}
                value={interimText ? `${inputText}${inputText ? " " : ""}${interimText}` : inputText}
                onChange={(e) => {
                  setInterimText("");
                  setInputText(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendTurn();
                  }
                }}
                placeholder={
                  isListening
                    ? "Đang nghe bạn nói bằng tiếng Anh..."
                    : "Bấm nút mic đỏ để nói, hoặc gõ câu tiếng Anh rồi nhấn Enter…"
                }
                className="flex-1 rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface-container-low px-3.5 py-2.5 font-body text-body-md text-light-on-surface dark:text-dark-on-surface resize-none focus:outline-none focus:ring-2 focus:ring-light-primary dark:focus:ring-dark-primary"
              />

              <button
                type="button"
                disabled={isSending || !`${inputText}${interimText}`.trim()}
                onClick={handleSendTurn}
                aria-label="Gửi câu nói"
                className="shrink-0 h-12 px-4 sm:px-5 rounded-2xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg font-semibold inline-flex items-center gap-1.5 shadow-md hover:opacity-95 disabled:opacity-50 transition"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  {isSending ? "hourglass_top" : "send"}
                </span>
                <span className="hidden sm:inline">{isSending ? "Đang gửi…" : "Gửi"}</span>
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
