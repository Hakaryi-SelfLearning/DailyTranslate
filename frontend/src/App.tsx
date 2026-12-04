import { useCallback, useEffect, useState } from "react";
import { api } from "./api/client";
import { ChristmasMusicPlayer } from "./components/ChristmasMusicPlayer";
import { Navbar, type NavTab } from "./components/Layout/Navbar";
import { StreakCalendarDialog } from "./components/StreakCalendarDialog";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { FlashcardsPage } from "./pages/FlashcardsPage";
import { LibraryPage } from "./pages/LibraryPage";
import { SettingsPage } from "./pages/SettingsPage";
import { WorkspacePage } from "./pages/WorkspacePage";
import type { Lesson, StreakInfo } from "./types";

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("workspace");
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [selectedLessonId, setSelectedLessonId] = useState<number | null>(null);
  const [ankiConnected, setAnkiConnected] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [streak, setStreak] = useState<StreakInfo | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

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
          ? `Không thể kết nối Backend (${err.message}). Hãy chắc chắn máy chủ FastAPI đang chạy.`
          : "Không thể kết nối Backend."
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
    refreshLessons();
    refreshStreak();
    api
      .ankiStatus()
      .then((res) => setAnkiConnected(res.connected))
      .catch(() => setAnkiConnected(false));
  }, [refreshLessons, refreshStreak]);

  const handleCheckinToday = async () => {
    const updated = await api.checkinStreak();
    setStreak(updated);
  };

  return (
    <div className="app-shell">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        streakDays={streak?.current_streak ?? 0}
        studiedToday={Boolean(streak?.studied_today)}
        onOpenCalendar={() => setCalendarOpen(true)}
        ankiConnected={ankiConnected}
      />

      <main className="main-container">
        {backendError && (
          <div
            role="alert"
            className="card"
            style={{
              padding: "12px 16px",
              marginBottom: 16,
              background: "var(--color-danger-soft)",
              color: "var(--color-danger)",
              fontWeight: 600,
            }}
          >
            {backendError}
          </div>
        )}

        {activeTab === "workspace" && (
          <WorkspacePage
            lessons={lessons}
            selectedLessonId={selectedLessonId}
            onSelectLesson={setSelectedLessonId}
            onRefreshLessons={refreshLessons}
            onGoToFlashcards={() => setActiveTab("flashcards")}
            streak={streak}
            onRefreshStreak={refreshStreak}
            onOpenCalendar={() => setCalendarOpen(true)}
          />
        )}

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
      </main>

      <StreakCalendarDialog
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        streak={streak}
        onCheckinToday={handleCheckinToday}
      />

      <ChristmasMusicPlayer />
    </div>
  );
}

export default App;
