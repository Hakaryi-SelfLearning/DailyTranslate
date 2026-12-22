import type {
  AnalyticsData,
  AppSettings,
  AuthResponse,
  AuthUser,
  Flashcard,
  Lesson,
  MqmError,
  RssPreset,
  ScoreSummary,
  StreakInfo,
  TranslateResponse,
} from "../types";

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || "").trim().replace(/\/+$/, "");
const API_BASE = rawApiBase || "/api";
const AUTH_TOKEN_KEY = "dt_auth_token";

/**
 * Resolve a backend asset path like "/api/covers/abc.jpg" against API_BASE
 * so cross-origin deployments (e.g. Cloudflare Workers + Render) load images from Render.
 */
export function resolveApiUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^(?:https?:)?\/\//i.test(path) || path.startsWith("data:")) {
    return path;
  }
  if (path.startsWith("/api/") && API_BASE !== "/api") {
    return `${API_BASE}${path.slice(4)}`;
  }
  return path;
}

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null): void {
  try {
    if (token && token.trim()) {
      localStorage.setItem(AUTH_TOKEN_KEY, token.trim());
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!resp.ok) {
    if (resp.status === 401 && token && !path.startsWith("/auth/")) {
      setAuthToken(null);
    }
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(errBody.detail || `Lỗi API (${resp.status})`);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string }>("/health"),
  authMe: () => request<{ user: AuthUser | null }>("/auth/me"),
  authLogin: (email: string, password: string) =>
    request<AuthResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  authRegister: (full_name: string, email: string, password: string) =>
    request<AuthResponse>("/auth/register", {
      method: "POST",
      body: JSON.stringify({ full_name, email, password }),
    }),
  authRecover: (email: string) =>
    request<{ sent: boolean }>("/auth/recover", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  listPublicLessons: () =>
    request<import("../types").PublicLessonSummary[]>("/public/lessons"),
  getPublicLesson: (slugOrId: string) =>
    request<import("../types").PublicLessonDetail>(
      `/public/lessons/${encodeURIComponent(slugOrId)}`
    ),
  listLessons: () => request<Lesson[]>("/lessons"),
  getLesson: (id: number) => request<Lesson>(`/lessons/${id}`),
  deleteLesson: (id: number) => request<{ deleted: boolean }>(`/lessons/${id}`, { method: "DELETE" }),
  generateLessonCover: (id: number, force = false) =>
    request<{ cover_url: string | null; generated: boolean }>(`/lessons/${id}/cover`, {
      method: "POST",
      body: JSON.stringify({ force }),
    }),

  getRssSources: () => request<RssPreset[]>("/rss/sources"),
  createRssSource: (payload: {
    name: string;
    url: string;
    description: string;
    category: string;
    auto_fetch: boolean;
  }) =>
    request<RssPreset>("/rss/sources", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  toggleRssSource: (id: number, auto_fetch: boolean) =>
    request<RssPreset>(`/rss/sources/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ auto_fetch }),
    }),
  deleteRssSource: (id: number) =>
    request<{ deleted: boolean }>(`/rss/sources/${id}`, { method: "DELETE" }),
  ingestRss: (feed_url: string, source_name: string, limit = 1) =>
    request<{ created_count: number; lesson_ids: number[] }>("/ingest/rss", {
      method: "POST",
      body: JSON.stringify({ feed_url, source_name, limit, auto_scaffold: true }),
    }),
  autoIngestRss: (limit = 3) =>
    request<{ created_count: number; lesson_ids: number[]; sources_checked: number }>("/ingest/rss/auto", {
      method: "POST",
      body: JSON.stringify({ limit, auto_scaffold: true }),
    }),
  ingestText: (payload: {
    title: string;
    raw_text: string;
    source_name: string;
    source_url: string;
    author: string;
  }) =>
    request<{ created_count: number; lesson_ids: number[] }>("/ingest/text", {
      method: "POST",
      body: JSON.stringify({ ...payload, auto_scaffold: true }),
    }),

  diagnoseRound1: (lessonId: number, user_translation: string, target_sentence?: string) =>
    request<{ errors: MqmError[]; encouragement: string }>(`/lessons/${lessonId}/diagnose`, {
      method: "POST",
      body: JSON.stringify({ user_translation, target_sentence: target_sentence || null }),
    }),

  reviseRound2: (lessonId: number, user_translation: string, target_sentence?: string) =>
    request<{
      remaining_errors: MqmError[];
      score: ScoreSummary;
      native_polish: string;
      reference_translation: string;
      anki_cards: Array<{ front_vi: string; back_en: string; note: string }>;
      saved_cards: Flashcard[];
    }>(`/lessons/${lessonId}/revise`, {
      method: "POST",
      body: JSON.stringify({ user_translation, target_sentence: target_sentence || null }),
    }),

  listFlashcards: () => request<Flashcard[]>("/flashcards"),
  explainVocab: (payload: {
    lesson_id: number;
    term: string;
    english_sentence: string;
    vietnamese_context?: string;
  }) =>
    request<{ meaning_vi: string; pos?: string; note: string; example_en: string; offline: boolean }>(
      "/vocab/explain",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    ),
  createFlashcard: (payload: {
    lesson_id?: number | null;
    front_vi: string;
    back_en: string;
    pos?: string;
    note?: string;
  }) =>
    request<Flashcard>("/flashcards", {
      method: "POST",
      body: JSON.stringify({ ...payload, lesson_id: payload.lesson_id ?? null }),
    }),
  translate: (payload: {
    text: string;
    source_lang: "en" | "vi";
    target_lang: "en" | "vi";
    tone: string;
  }) =>
    request<TranslateResponse>("/translate", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteFlashcard: (id: number) => request<{ deleted: boolean }>(`/flashcards/${id}`, { method: "DELETE" }),
  deleteAllFlashcards: () => request<{ deleted_count: number }>("/flashcards", { method: "DELETE" }),
  ankiStatus: () => request<{ connected: boolean; version?: number; error?: string }>("/anki/status"),
  ankiSync: (card_ids?: number[]) =>
    request<{ synced_count: number; duplicate_count?: number; message?: string }>("/anki/sync", {
      method: "POST",
      body: JSON.stringify({ card_ids: card_ids ?? null }),
    }),
  supabaseStatus: () => request<{ connected: boolean; error?: string }>("/supabase/status"),
  syncFlashcardsToSupabase: (card_ids?: number[], lesson_id?: number | null) =>
    request<import("../types").TopicSyncResponse>("/flashcards/sync-supabase", {
      method: "POST",
      body: JSON.stringify({
        card_ids: card_ids ?? null,
        lesson_id: lesson_id ?? null,
      }),
    }),

  getSettings: () => request<AppSettings>("/settings"),
  saveSettings: (settings: AppSettings) =>
    request<AppSettings>("/settings", {
      method: "POST",
      body: JSON.stringify(settings),
    }),

  getStreak: () => request<StreakInfo>("/streak"),
  checkinStreak: (study_date?: string) =>
    request<StreakInfo>("/streak/checkin", {
      method: "POST",
      body: JSON.stringify(study_date ? { study_date } : {}),
    }),
  getAnalytics: () => request<AnalyticsData>("/analytics"),
};
