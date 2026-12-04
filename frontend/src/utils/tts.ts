import { christmasMusic } from "../audio/christmasMusicEngine";

export interface TtsOptions {
  lang?: "en-US" | "en-GB";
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
  if (!isTtsSupported() || !text.trim()) return;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text.trim());
  const targetLang = options.lang ?? "en-US";
  utterance.lang = targetLang;
  utterance.rate = options.rate ?? 1.0;

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    voices.find((v) => v.lang === targetLang) ||
    voices.find((v) => v.lang.startsWith("en"));
  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  utterance.onstart = () => {
    christmasMusic.setDucked(true);
    options.onStart?.();
  };
  const handleEnd = () => {
    christmasMusic.setDucked(false);
    options.onEnd?.();
  };
  utterance.onend = handleEnd;
  utterance.onerror = handleEnd;

  window.speechSynthesis.speak(utterance);
}
