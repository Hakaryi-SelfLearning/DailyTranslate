import { christmasMusic } from "../audio/christmasMusicEngine";

export type TtsLang = "en-US" | "en-GB" | "vi-VN";

export interface TtsOptions {
  lang?: TtsLang;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
}

export function isTtsSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  window.speechSynthesis.cancel();
  christmasMusic.setDucked(false);
}

export function speakText(text: string, options: TtsOptions = {}): void {
  if (!isTtsSupported() || !text.trim()) {
    options.onEnd?.();
    return;
  }
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text.trim());
  const targetLang: TtsLang = options.lang ?? "en-US";
  utterance.lang = targetLang;
  utterance.rate = options.rate ?? 1.0;

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    targetLang === "vi-VN"
      ? voices.find((v) => v.lang.toLowerCase() === "vi-vn") ||
        voices.find((v) => v.lang.toLowerCase().startsWith("vi"))
      : voices.find((v) => v.lang === targetLang) ||
        voices.find((v) => v.lang.toLowerCase().startsWith("en"));

  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  let finished = false;
  utterance.onstart = () => {
    christmasMusic.setDucked(true);
    options.onStart?.();
  };
  const handleEnd = () => {
    if (finished) return;
    finished = true;
    christmasMusic.setDucked(false);
    options.onEnd?.();
  };
  utterance.onend = handleEnd;
  utterance.onerror = handleEnd;

  window.speechSynthesis.speak(utterance);
}
