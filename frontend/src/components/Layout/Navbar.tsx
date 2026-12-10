import { BarChart3, BookOpen, CalendarDays, Flame, Layers, Library, Settings, Sun } from "lucide-react";
import type { Theme } from "../../hooks/useTheme";
import { NavbarCat } from "../CartoonCats";
import { LiquidTabs, ThemeSwitch, type LiquidTabItem } from "../pin-ui";

export type NavTab = "workspace" | "library" | "flashcards" | "analytics" | "settings";

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  streakDays: number;
  studiedToday: boolean;
  onOpenCalendar: () => void;
  ankiConnected: boolean;
  theme: Theme;
  onToggleTheme: () => void;
}

export function Navbar({
  activeTab,
  onSelectTab,
  streakDays,
  studiedToday,
  onOpenCalendar,
  ankiConnected,
  theme,
  onToggleTheme,
}: NavbarProps) {
  const navItems: LiquidTabItem[] = [
    { id: "workspace", label: "Luyện Dịch", icon: <BookOpen size={17} /> },
    { id: "library", label: "Kho Bài Học", icon: <Library size={17} /> },
    { id: "flashcards", label: "Ôn Tập & Anki", icon: <Layers size={17} /> },
    { id: "analytics", label: "Thống Kê", icon: <BarChart3 size={17} /> },
    { id: "settings", label: "Cài Đặt", icon: <Settings size={17} /> },
  ];

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <div className="brand">
          <div className="brand-icon" aria-hidden="true">
            <Sun size={22} strokeWidth={2.4} />
          </div>
          <div>
            <span className="brand-title">DailyTranslate</span>
            <span className="brand-sub">Dịch Chủ Động Việt → Anh (D2R)</span>
          </div>
          <NavbarCat />
        </div>

        <nav aria-label="Điều hướng chính" style={{ maxWidth: "100%" }}>
          <LiquidTabs
            items={navItems}
            value={activeTab}
            onChange={(id) => onSelectTab(id as NavTab)}
            layoutId="navbar-main-tabs"
            ariaLabel="Điều hướng chính"
            theme={theme}
          />
        </nav>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn ${studiedToday ? "btn-amber" : "btn-outline"}`}
            style={{ padding: "5px 12px", fontSize: "0.82rem", borderRadius: "var(--radius-pill)" }}
            title="Mở tờ lịch Streak học tập"
            data-streak-trigger=""
            onClick={onOpenCalendar}
          >
            <Flame size={15} color="var(--color-primary)" aria-hidden="true" />
            <span>{streakDays} ngày streak</span>
            <CalendarDays size={14} aria-hidden="true" />
          </button>
          <span
            className={`badge ${ankiConnected ? "badge-success" : "badge-neutral"}`}
            title="Trạng thái kết nối AnkiConnect cục bộ"
          >
            <span>{ankiConnected ? "Anki: Đã kết nối" : "Anki: Chưa mở"}</span>
          </span>
          <ThemeSwitch theme={theme} onToggle={onToggleTheme} size="sm" />
        </div>
      </div>
    </header>
  );
}
