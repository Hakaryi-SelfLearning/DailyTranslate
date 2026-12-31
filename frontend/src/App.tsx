import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  api,
  clearAuthTokens,
  getAuthToken,
  getRefreshToken,
  setActiveBackupUserId,
} from "./api/client";
import { ChristmasMusicPlayer } from "./components/ChristmasMusicPlayer";
import { Navbar, TopUtilityBar, type NavTab } from "./components/Layout/Navbar";
import { QuickJumpPalette } from "./components/Layout/QuickJumpPalette";
import { StreakCalendarDialog } from "./components/StreakCalendarDialog";
import { useTheme } from "./hooks/useTheme";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { AuthPage } from "./pages/AuthPage";
import { ClozeSprintPage } from "./pages/ClozeSprintPage";
import { DictationPage } from "./pages/DictationPage";
import { FlashcardsPage } from "./pages/FlashcardsPage";
import { HomePage } from "./pages/HomePage";
import { LibraryPage } from "./pages/LibraryPage";
import { ProfilePage } from "./pages/ProfilePage";
import { PublicLessonPage } from "./pages/PublicLessonPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ShadowingPage } from "./pages/ShadowingPage";
import { SpeakingPage } from "./pages/SpeakingPage";
import { TranslatePage } from "./pages/TranslatePage";
import { WorkspacePage } from "./pages/WorkspacePage";
import {
  TAB_SEO_MAP,
  applyRouteSeo,
  parseLessonSlugFromPathname,
  tabFromPathname,
} from "./seo";
import type { AuthUser, Lesson, StreakInfo } from "./types";

const ChristmasSceneOverlay = lazy(() =>
  import("./components/ChristmasSceneOverlay").then((m) => ({
    default: m.ChristmasSceneOverlay,
  }))
);

const LEGACY_SELECTED_LESSON_STORAGE_KEY = "dt_selected_lesson_id";

function lessonStorageKey(userId?: string | null): string {
  return userId
    ? `dt_selected_lesson_id_${userId}`
    : "dt_selected_lesson_id_guest";
}

function getSavedLessonId(userId?: string | null): number | null {
  try {
    const raw =
      localStorage.getItem(lessonStorageKey(userId)) ??
      localStorage.getItem(LEGACY_SELECTED_LESSON_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function saveLessonId(userId: string | null | undefined, id: number | null): void {
  if (id === null) return;
  try {
    localStorage.setItem(lessonStorageKey(userId), String(id));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

function pickMostRecentLessonId(lessons: Lesson[]): number | null {
  if (!lessons.length) return null;
  let bestLesson: Lesson | null = null;
  let bestTimestamp = "";
  for (const lesson of lessons) {
    const latestAttempt = lesson.attempts?.[lesson.attempts.length - 1];
    const ts = latestAttempt?.created_at || "";
    if (ts && ts > bestTimestamp) {
      bestTimestamp = ts;
      bestLesson = lesson;
    }
  }
  if (bestLesson) return bestLesson.id;
  const drafting = lessons.find((l) => l.status === "drafting");
  return drafting?.id ?? lessons[0].id;
}

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTabState] = useState<NavTab>(() =>
    typeof window !== "undefined" ? tabFromPathname(window.location.pathname) : "workspace"
  );
  const [publicLessonSlug, setPublicLessonSlug] = useState<string | null>(() =>
    typeof window !== "undefined" ? parseLessonSlugFromPathname(window.location.pathname) : null
  );
  const [showHome, setShowHome] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    const p = window.location.pathname.replace(/\/+$/, "") || "/";
    return (p === "/" || p === "/gioi-thieu") && !parseLessonSlugFromPathname(window.location.pathname);
  });

  const setActiveTab = useCallback((tab: NavTab) => {
    setPublicLessonSlug(null);
    setShowHome(false);
    setActiveTabState(tab);
    if (typeof window === "undefined") return;
    const targetPath = TAB_SEO_MAP[tab].path;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab }, "", targetPath);
    }
    applyRouteSeo(tab, targetPath);
  }, []);

  const handleGoHome = useCallback(() => {
    setPublicLessonSlug(null);
    setShowHome(true);
    if (typeof window === "undefined") return;
    if (window.location.pathname !== "/gioi-thieu") {
      window.history.pushState({ home: true }, "", "/gioi-thieu");
    }
    applyRouteSeo("workspace", "/gioi-thieu");
  }, []);

  useEffect(() => {
    if (!publicLessonSlug) {
      applyRouteSeo(activeTab, showHome ? "/" : window.location.pathname);
    }
    const onPopState = () => {
      const p = window.location.pathname.replace(/\/+$/, "") || "/";
      const slug = parseLessonSlugFromPathname(p);
      setPublicLessonSlug(slug);
      if (slug) {
        setShowHome(false);
      } else if (p === "/gioi-thieu" || (p === "/" && !getAuthToken() && !getRefreshToken())) {
        setShowHome(true);
        applyRouteSeo("workspace", p);
      } else {
        setShowHome(false);
        const nextTab = tabFromPathname(p);
        setActiveTabState(nextTab);
        applyRouteSeo(nextTab, p);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(() =>
    getSavedLessonId(null)
  );
  const [ankiConnected, setAnkiConnected] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [authChecked, setAuthChecked] = useState(
    () => !getAuthToken() && !getRefreshToken()
  );
  const activeUserId = user?.id ?? null;

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickJumpOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, []);

  useEffect(() => {
    if (!authChecked || selectedLessonId === null) return;
    saveLessonId(activeUserId, selectedLessonId);
  }, [authChecked, activeUserId, selectedLessonId]);

  const refreshLessons = useCallback(async () => {
    try {
      const data = await api.listLessons();
      setLessons(data);
      setBackendError(null);
      setSelectedLessonId((prev) => {
        if (prev && data.some((l) => l.id === prev)) return prev;
        const saved = getSavedLessonId(activeUserId);
        if (saved && data.some((l) => l.id === saved)) return saved;
        return pickMostRecentLessonId(data);
      });
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? `Không thể kết nối máy chủ học tập (${err.message}). Hãy chắc chắn ứng dụng nền đang chạy.`
          : "Không thể kết nối máy chủ học tập."
      );
    }
  }, [activeUserId]);

  const refreshStreak = useCallback(async () => {
    try {
      const data = await api.getStreak();
      setStreak(data);
    } catch {
      // Ignore streak fetch error if backend offline
    }
  }, []);

  useEffect(() => {
    const hasSession = Boolean(getAuthToken() || getRefreshToken());
    if (!hasSession) {
      setAuthChecked(true);
      return;
    }
    api
      .authMe()
      .then((res) => {
        if (res.user) {
          setUser(res.user);
          const saved = getSavedLessonId(res.user.id);
          if (saved !== null) {
            setSelectedLessonId(saved);
          }
          const p = typeof window !== "undefined" ? window.location.pathname.replace(/\/+$/, "") || "/" : "/";
          if (p === "/") {
            setShowHome(false);
            setActiveTabState("workspace");
            window.history.replaceState({ tab: "workspace" }, "", TAB_SEO_MAP.workspace.path);
            applyRouteSeo("workspace", TAB_SEO_MAP.workspace.path);
          }
        } else {
          clearAuthTokens();
          setUser(null);
        }
      })
      .catch(() => {
        clearAuthTokens();
        setUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    setActiveBackupUserId(activeUserId);
    refreshLessons();
    refreshStreak();
    api
      .ankiStatus()
      .then((res) => setAnkiConnected(res.connected))
      .catch(() => setAnkiConnected(false));
  }, [authChecked, activeUserId, refreshLessons, refreshStreak]);

  const handleAuthSuccess = (loggedInUser: AuthUser) => {
    setActiveBackupUserId(loggedInUser.id);
    setSelectedLessonId(getSavedLessonId(loggedInUser.id));
    setUser(loggedInUser);
    setShowAuth(false);
    setShowHome(false);
    setActiveTab("workspace");
  };

  const handleLogout = () => {
    clearAuthTokens();
    setActiveBackupUserId(null);
    setUser(null);
    setSelectedLessonId(getSavedLessonId(null));
    setShowHome(true);
    if (typeof window !== "undefined") {
      window.history.pushState({ home: true }, "", "/");
      applyRouteSeo("workspace", "/");
    }
  };

  const handleCheckinToday = async () => {
    const updated = await api.checkinStreak();
    setStreak(updated);
  };

  if (showAuth) {
    return (
      <AuthPage
        onAuthSuccess={handleAuthSuccess}
        onBack={() => setShowAuth(false)}
      />
    );
  }

  if (showHome && !authChecked && (getAuthToken() || getRefreshToken())) {
    return (
      <div className="min-h-screen bg-light-surface dark:bg-dark-surface flex items-center justify-center">
        <div
          role="status"
          aria-label="Đang kiểm tra đăng nhập"
          className="w-10 h-10 rounded-full border-4 border-light-primary/20 dark:border-dark-primary/20 border-t-light-primary dark:border-t-dark-primary animate-spin"
        />
      </div>
    );
  }

  if (showHome) {
    return (
      <HomePage
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenAuth={() => setShowAuth(true)}
        isLoggedIn={Boolean(user)}
        onEnterApp={(tab = "workspace") => {
          setShowHome(false);
          setActiveTab(tab);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased selection:bg-light-primary-container dark:selection:bg-dark-primary-container selection:text-light-on-primary-container dark:selection:text-dark-on-primary-container">
      <Suspense fallback={null}>
        <ChristmasSceneOverlay theme={theme} />
      </Suspense>

      <div className="relative z-10 min-h-screen flex flex-col lg:flex-row">
        <Navbar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onGoHome={handleGoHome}
          ankiConnected={ankiConnected}
          user={user}
          onOpenAuth={() => setShowAuth(true)}
          onLogout={handleLogout}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <TopUtilityBar
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            onOpenQuickJump={() => setQuickJumpOpen(true)}
            onGoHome={handleGoHome}
            streakDays={streak?.current_streak ?? 0}
            studiedToday={Boolean(streak?.studied_today)}
            onOpenCalendar={() => setCalendarOpen(true)}
            ankiConnected={ankiConnected}
            theme={theme}
            onToggleTheme={toggleTheme}
          />

          <main className="flex-1 min-w-0 max-w-[1280px] w-full mx-auto px-gutter-md sm:px-page-margin py-gutter-lg pb-28 flex flex-col gap-gutter-lg">
          {backendError && (
            <div
              role="alert"
              className="rounded-xl bg-light-error-container dark:bg-dark-error-container border border-light-error/30 dark:border-dark-error/40 text-light-on-error-container dark:text-dark-on-error-container px-4 py-3 font-label text-label-lg flex items-center gap-2"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                warning
              </span>
              <span>{backendError}</span>
            </div>
          )}

          {publicLessonSlug ? (
            <PublicLessonPage
              slug={publicLessonSlug}
              onPracticeLesson={(id) => {
                setSelectedLessonId(id);
                setActiveTab("workspace");
              }}
              onBackToLibrary={() => setActiveTab("library")}
            />
          ) : (
            <div key={activeUserId ?? "guest"} className="contents">
              {activeTab === "workspace" && (
                <WorkspacePage
                  lessons={lessons}
                  selectedLessonId={selectedLessonId}
                  onSelectLesson={setSelectedLessonId}
                  onRefreshLessons={refreshLessons}
                  onGoToFlashcards={() => setActiveTab("flashcards")}
                  streak={streak}
                  onRefreshStreak={refreshStreak}
                  userId={activeUserId}
                />
              )}

              {activeTab === "speaking" && (
                <SpeakingPage onRefreshStreak={refreshStreak} />
              )}

              {activeTab === "dictation" && (
                <DictationPage lessons={lessons} onRefreshStreak={refreshStreak} />
              )}

              {activeTab === "cloze" && (
                <ClozeSprintPage lessons={lessons} onRefreshStreak={refreshStreak} />
              )}

              {activeTab === "shadowing" && (
                <ShadowingPage lessons={lessons} onRefreshStreak={refreshStreak} />
              )}

              {activeTab === "translate" && <TranslatePage />}

              {activeTab === "library" && (
                <LibraryPage
                  lessons={lessons}
                  onRefreshLessons={refreshLessons}
                  onOpenLesson={(id) => {
                    setSelectedLessonId(id);
                    setActiveTab("workspace");
                  }}
                />
              )}

              {activeTab === "flashcards" && <FlashcardsPage />}

              {activeTab === "analytics" && <AnalyticsPage />}

              {activeTab === "profile" && <ProfilePage />}

              {activeTab === "settings" && <SettingsPage onAnkiStatusChange={setAnkiConnected} />}
            </div>
          )}
          </main>
        </div>

        <QuickJumpPalette
          open={quickJumpOpen}
          onClose={() => setQuickJumpOpen(false)}
          lessons={lessons}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onSelectLesson={setSelectedLessonId}
        />

        <StreakCalendarDialog
          open={calendarOpen}
          onClose={() => setCalendarOpen(false)}
          streak={streak}
          onCheckinToday={handleCheckinToday}
          theme={theme}
        />

        <ChristmasMusicPlayer />
      </div>
    </div>
  );
}

export default App;
