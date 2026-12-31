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
const AUTH_REFRESH_TOKEN_KEY = "dt_auth_refresh_token";
const GUEST_ID_KEY = "dt_guest_id";

export function getOrCreateGuestId(): string {
  try {
    const existing = (localStorage.getItem(GUEST_ID_KEY) || "").trim();
    if (/^guest_[a-zA-Z0-9_-]{8,48}$/.test(existing)) {
      return existing;
    }
    const rand =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID().replace(/-/g, "").slice(0, 20)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
    const next = `guest_${rand}`;
    localStorage.setItem(GUEST_ID_KEY, next);
    return next;
  } catch {
    return "guest_fallback01";
  }
}

let activeBackupUserId = "guest";

export function setActiveBackupUserId(userId: string | null | undefined): void {
  const clean = (userId || "").trim();
  activeBackupUserId = clean || getOrCreateGuestId();
}

function flashcardBackupKey(): string {
  return `dt_flashcards_backup_${activeBackupUserId}`;
}

function readFlashcardBackup(): Flashcard[] {
  try {
    const raw = localStorage.getItem(flashcardBackupKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFlashcardBackup(cards: Flashcard[]): void {
  try {
    localStorage.setItem(flashcardBackupKey(), JSON.stringify(cards));
  } catch {
    // Ignore storage quota / privacy errors
  }
}

function upsertBackupCards(incoming: Flashcard[]): void {
  if (!incoming.length) return;
  const current = readFlashcardBackup();
  const byKey = new Map<string, Flashcard>();
  for (const c of current) {
    const key = (c.back_en || "").trim().toLowerCase();
    if (key) byKey.set(key, c);
  }
  for (const c of incoming) {
    const key = (c.back_en || "").trim().toLowerCase();
    if (key) byKey.set(key, c);
  }
  writeFlashcardBackup(Array.from(byKey.values()));
}

function removeBackupCardById(id: number): void {
  const current = readFlashcardBackup();
  writeFlashcardBackup(current.filter((c) => c.id !== id));
}

function removeBackupCardsBySyncScope(cardIds?: number[], lessonId?: number | null): void {
  const current = readFlashcardBackup();
  if (cardIds && cardIds.length > 0) {
    const idSet = new Set(cardIds);
    writeFlashcardBackup(current.filter((c) => !idSet.has(c.id)));
  } else if (lessonId !== null && lessonId !== undefined) {
    writeFlashcardBackup(current.filter((c) => c.lesson_id !== lessonId));
  } else {
    writeFlashcardBackup([]);
  }
}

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

export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(AUTH_REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setRefreshToken(token: string | null): void {
  try {
    if (token && token.trim()) {
      localStorage.setItem(AUTH_REFRESH_TOKEN_KEY, token.trim());
    } else {
      localStorage.removeItem(AUTH_REFRESH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function clearAuthTokens(): void {
  setAuthToken(null);
  setRefreshToken(null);
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (refreshPromise) return refreshPromise;
  const refresh_token = getRefreshToken();
  if (!refresh_token) return false;

  refreshPromise = (async () => {
    try {
      const resp = await fetch(`${API_BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token }),
      });
      if (!resp.ok) {
        clearAuthTokens();
        return false;
      }
      const data = (await resp.json()) as Partial<AuthResponse>;
      if (!data.access_token) {
        clearAuthTokens();
        return false;
      }
      setAuthToken(data.access_token);
      if (data.refresh_token) {
        setRefreshToken(data.refresh_token);
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(path: string, options?: RequestInit, _retried = false): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options?.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  } else {
    headers["X-Guest-Id"] = getOrCreateGuestId();
  }
  const resp = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!resp.ok) {
    if (
      resp.status === 401 &&
      !_retried &&
      path !== "/auth/login" &&
      path !== "/auth/register" &&
      path !== "/auth/refresh"
    ) {
      const refreshed = await tryRefreshSession();
      if (refreshed) {
        return request<T>(path, options, true);
      }
      if (token) {
        clearAuthTokens();
      }
    }
    const errBody = await resp.json().catch(() => ({}));
    throw new Error(errBody.detail || `Lỗi API (${resp.status})`);
  }
  return resp.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string }>("/health"),
  authMe: () => request<{ user: AuthUser | null }>("/auth/me"),
  authRefresh: (refresh_token: string) =>
    request<AuthResponse>("/auth/refresh", {
      method: "POST",
      body: JSON.stringify({ refresh_token }),
    }),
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
    request<{
      errors: MqmError[];
      encouragement: string;
      model_used?: string;
      used_fallback?: boolean;
    }>(`/lessons/${lessonId}/diagnose`, {
      method: "POST",
      body: JSON.stringify({ user_translation, target_sentence: target_sentence || null }),
    }),

  reviseRound2: async (
    lessonId: number,
    user_translation: string,
    target_sentence?: string,
    options?: {
      revealed_hints_count?: number;
      total_hints_count?: number;
      scaffolding_level?: string;
    }
  ) => {
    const res = await request<{
      remaining_errors: MqmError[];
      score: ScoreSummary;
      native_polish: string;
      reference_translation: string;
      anki_cards: Array<{ front_vi: string; back_en: string; note: string }>;
      saved_cards: Flashcard[];
      attempt_id?: number;
      independence_score?: number;
      revealed_hints_count?: number;
      enqueued_retranslation?: boolean;
      model_used?: string;
      used_fallback?: boolean;
    }>(`/lessons/${lessonId}/revise`, {
      method: "POST",
      body: JSON.stringify({
        user_translation,
        target_sentence: target_sentence || null,
        revealed_hints_count: options?.revealed_hints_count ?? 0,
        total_hints_count: options?.total_hints_count ?? 0,
        scaffolding_level: options?.scaffolding_level ?? "full",
      }),
    });
    if (res.saved_cards?.length) {
      upsertBackupCards(res.saved_cards);
    }
    return res;
  },

  listFlashcards: async () => {
    const remote = await request<Flashcard[]>("/flashcards");
    const backup = readFlashcardBackup();
    const remoteKeys = new Set(remote.map((c) => (c.back_en || "").trim().toLowerCase()));
    const missing = backup.filter((c) => {
      const k = (c.back_en || "").trim().toLowerCase();
      return k && (c.front_vi || "").trim() && !remoteKeys.has(k);
    });
    if (missing.length === 0) {
      writeFlashcardBackup(remote);
      return remote;
    }
    // Render may have restarted and reset SQLite — auto-restore unsynced cards once
    for (const card of missing) {
      const payloadBase = {
        front_vi: card.front_vi,
        back_en: card.back_en,
        pos: card.pos || "",
        note: card.note || "",
      };
      try {
        await request<Flashcard>("/flashcards", {
          method: "POST",
          body: JSON.stringify({ ...payloadBase, lesson_id: card.lesson_id ?? null }),
        });
      } catch {
        try {
          await request<Flashcard>("/flashcards", {
            method: "POST",
            body: JSON.stringify({ ...payloadBase, lesson_id: null }),
          });
        } catch {
          // Ignore individual restore failure; keep backup intact for next retry
        }
      }
    }
    const refreshed = await request<Flashcard[]>("/flashcards");
    writeFlashcardBackup(refreshed.length >= backup.length ? refreshed : [...refreshed, ...missing.filter((m) => !refreshed.some((r) => (r.back_en || "").trim().toLowerCase() === (m.back_en || "").trim().toLowerCase()))]);
    return refreshed;
  },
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
  createFlashcard: async (payload: {
    lesson_id?: number | null;
    front_vi: string;
    back_en: string;
    pos?: string;
    note?: string;
  }) => {
    const created = await request<Flashcard>("/flashcards", {
      method: "POST",
      body: JSON.stringify({ ...payload, lesson_id: payload.lesson_id ?? null }),
    });
    upsertBackupCards([created]);
    return created;
  },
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
  deleteFlashcard: async (id: number) => {
    const res = await request<{ deleted: boolean }>(`/flashcards/${id}`, { method: "DELETE" });
    removeBackupCardById(id);
    return res;
  },
  deleteAllFlashcards: async () => {
    const res = await request<{ deleted_count: number }>("/flashcards", { method: "DELETE" });
    writeFlashcardBackup([]);
    return res;
  },
  ankiStatus: () => request<{ connected: boolean; version?: number; error?: string }>("/anki/status"),
  ankiSync: (card_ids?: number[]) =>
    request<{ synced_count: number; duplicate_count?: number; message?: string }>("/anki/sync", {
      method: "POST",
      body: JSON.stringify({ card_ids: card_ids ?? null }),
    }),
  supabaseStatus: () => request<{ connected: boolean; error?: string }>("/supabase/status"),
  syncFlashcardsToSupabase: async (card_ids?: number[], lesson_id?: number | null) => {
    const res = await request<import("../types").TopicSyncResponse>("/flashcards/sync-supabase", {
      method: "POST",
      body: JSON.stringify({
        card_ids: card_ids ?? null,
        lesson_id: lesson_id ?? null,
      }),
    });
    if (res.supabase_synced) {
      removeBackupCardsBySyncScope(card_ids, lesson_id);
    }
    return res;
  },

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

  listSpeakingSessions: () =>
    request<import("../types").SpeakingSession[]>("/speaking/sessions"),
  startSpeakingSession: (topic: string, level: string, eval_interval = 3) =>
    request<import("../types").SpeakingSession>("/speaking/start", {
      method: "POST",
      body: JSON.stringify({ topic, level, eval_interval }),
    }),
  sendSpeakingTurn: (session_id: string, user_message: string) =>
    request<import("../types").SpeakingTurnResponse>("/speaking/turn", {
      method: "POST",
      body: JSON.stringify({ session_id, user_message }),
    }),
  deleteSpeakingSession: (sessionId: string) =>
    request<{ deleted: boolean }>(`/speaking/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),

  // Group 1: Known Vocab, Micro-Reflection, Error Patterns, Drills, Delayed Re-translation
  getKnownVocab: () =>
    request<import("../types").KnownVocabItem[]>("/known-vocab"),
  addKnownVocab: (term_en: string, vi_phrase = "") =>
    request<import("../types").KnownVocabItem>("/known-vocab", {
      method: "POST",
      body: JSON.stringify({ term_en, vi_phrase }),
    }),
  deleteKnownVocab: (id: number) =>
    request<{ deleted: boolean }>(`/known-vocab/${id}`, { method: "DELETE" }),

  getLessonReflections: (lessonId: number) =>
    request<import("../types").LessonReflection[]>(`/lessons/${lessonId}/reflections`),
  createReflection: (
    lessonId: number,
    payload: { attempt_id?: number | null; selected_errors: string[]; note: string }
  ) =>
    request<import("../types").LessonReflection>(`/lessons/${lessonId}/reflections`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  analyzeErrorPatterns: () =>
    request<import("../types").ErrorPatternReport>("/analytics/error-patterns", {
      method: "POST",
    }),
  generateDrill: (payload?: { pattern_ids?: string[]; count?: number }) =>
    request<import("../types").DrillGenerateResponse>("/drills/generate", {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),
  gradeDrill: (
    items: Array<{ vi_sentence: string; user_translation: string; target_pattern?: string }>
  ) =>
    request<import("../types").DrillGradeResponse>("/drills/grade", {
      method: "POST",
      body: JSON.stringify({ items }),
    }),

  getDueRetranslations: (includeUpcoming = false) =>
    request<import("../types").RetranslationDueResponse>(
      `/retranslation/due${includeUpcoming ? "?include_upcoming=true" : ""}`
    ),
  submitRetranslation: (itemId: number, user_translation: string) =>
    request<import("../types").RetranslationSubmitResponse>(
      `/retranslation/${itemId}/submit`,
      {
        method: "POST",
        body: JSON.stringify({ user_translation }),
      }
    ),

  // User Profile & Achievements
  getProfile: () => request<import("../types").ProfileResponse>("/profile"),
  updateProfile: (payload: {
    display_name: string;
    bio: string;
    target_cefr: string;
    daily_goal_minutes: number;
    avatar_emoji: string;
  }) =>
    request<import("../types").ProfileResponse>("/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
