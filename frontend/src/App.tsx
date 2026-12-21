import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { api, getAuthToken, setAuthToken } from "./api/client";
import { ChristmasMusicPlayer } from "./components/ChristmasMusicPlayer";
import { Navbar, type NavTab } from "./components/Layout/Navbar";
import { StreakCalendarDialog } from "./components/StreakCalendarDialog";
import { useTheme } from "./hooks/useTheme";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { AuthPage } from "./pages/AuthPage";
import { FlashcardsPage } from "./pages/FlashcardsPage";
import { LibraryPage } from "./pages/LibraryPage";
import { PublicLessonPage } from "./pages/PublicLessonPage";
import { SettingsPage } from "./pages/SettingsPage";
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

const SELECTED_LESSON_STORAGE_KEY = "dt_selected_lesson_id";

function getInitialSelectedLessonId(): number | null {
  try {
    const raw = localStorage.getItem(SELECTED_LESSON_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export function App() {
  const { theme, toggleTheme } = useTheme();
  const [activeTab, setActiveTabState] = useState<NavTab>(() =>
    typeof window !== "undefined" ? tabFromPathname(window.location.pathname) : "workspace"
  );
  const [publicLessonSlug, setPublicLessonSlug] = useState<string | null>(() =>
    typeof window !== "undefined" ? parseLessonSlugFromPathname(window.location.pathname) : null
  );

  const setActiveTab = useCallback((tab: NavTab) => {
    setPublicLessonSlug(null);
    setActiveTabState(tab);
    if (typeof window === "undefined") return;
    const targetPath = TAB_SEO_MAP[tab].path;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab }, "", targetPath);
    }
    applyRouteSeo(tab, targetPath);
  }, []);

  useEffect(() => {
    if (!publicLessonSlug) {
      applyRouteSeo(activeTab, window.location.pathname);
    }
    const onPopState = () => {
      const slug = parseLessonSlugFromPathname(window.location.pathname);
      setPublicLessonSlug(slug);
      if (!slug) {
        const nextTab = tabFromPathname(window.location.pathname);
        setActiveTabState(nextTab);
        applyRouteSeo(nextTab, window.location.pathname);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(getInitialSelectedLessonId);
  const [ankiConnected, setAnkiConnected] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [authChecked, setAuthChecked] = useState(() => !getAuthToken());

  useEffect(() => {
    try {
      if (selectedLessonId !== null) {
        localStorage.setItem(SELECTED_LESSON_STORAGE_KEY, String(selectedLessonId));
      } else {
        localStorage.removeItem(SELECTED_LESSON_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota/privacy errors
    }
  }, [selectedLessonId]);

  const refreshLessons = useCallback(async () => {
    try {
      const data = await api.listLessons();
      setLessons(data);
      setBackendError(null);
      setSelectedLessonId((prev) => {
        if (prev && data.some((l) => l.id === prev)) return prev;
        return data[0]?.id ?? null;
      });
    } catch (err) {
      setBackendError(
        err instanceof Error
          ? `Không thể kết nối máy chủ học tập (${err.message}). Hãy chắc chắn ứng dụng nền đang chạy.`
          : "Không thể kết nối máy chủ học tập."
      );
    }
  }, []);

  const refreshStreak = useCallback(async () => {
    try {
      const data = await api.getStreak();
      setStreak(data);
    } catch {
      // Ignore streak fetch error if backend offline
    }
  }, []);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .authMe()
      .then((res) => {
        if (res.user) {
          setUser(res.user);
        } else {
          setAuthToken(null);
          setUser(null);
        }
      })
      .catch(() => {
        setAuthToken(null);
        setUser(null);
      })
      .finally(() => {
        setAuthChecked(true);
      });
  }, []);

  useEffect(() => {
    if (!authChecked) return;
    refreshLessons();
    refreshStreak();
    api
      .ankiStatus()
      .then((res) => setAnkiConnected(res.connected))
      .catch(() => setAnkiConnected(false));
  }, [authChecked, user?.id, refreshLessons, refreshStreak]);

  const handleAuthSuccess = (loggedInUser: AuthUser) => {
    setSelectedLessonId(null);
    setUser(loggedInUser);
    setShowAuth(false);
  };

  const handleLogout = () => {
    setAuthToken(null);
    setSelectedLessonId(null);
    setUser(null);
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

  return (
    <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased selection:bg-light-primary-container dark:selection:bg-dark-primary-container selection:text-light-on-primary-container dark:selection:text-dark-on-primary-container">
      <Suspense fallback={null}>
        <ChristmasSceneOverlay theme={theme} />
      </Suspense>

      <div className="relative z-10 min-h-screen flex flex-col lg:flex-row">
        <Navbar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          streakDays={streak?.current_streak ?? 0}
          studiedToday={Boolean(streak?.studied_today)}
          onOpenCalendar={() => setCalendarOpen(true)}
          ankiConnected={ankiConnected}
          theme={theme}
          onToggleTheme={toggleTheme}
          user={user}
          onOpenAuth={() => setShowAuth(true)}
          onLogout={handleLogout}
        />

        <main className="flex-1 min-w-0 max-w-[1280px] w-full mx-auto px-gutter-md sm:px-page-margin py-gutter-lg pb-24 flex flex-col gap-gutter-lg">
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
            <>
              {activeTab === "workspace" && (
                <WorkspacePage
                  lessons={lessons}
                  selectedLessonId={selectedLessonId}
                  onSelectLesson={setSelectedLessonId}
                  onRefreshLessons={refreshLessons}
                  onGoToFlashcards={() => setActiveTab("flashcards")}
                  streak={streak}
                  onRefreshStreak={refreshStreak}
                />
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

              {activeTab === "settings" && <SettingsPage onAnkiStatusChange={setAnkiConnected} />}
            </>
          )}
        </main>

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
