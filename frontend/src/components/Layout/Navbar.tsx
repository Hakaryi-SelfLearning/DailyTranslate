import { BarChart3, BookOpen, CalendarDays, Flame, Layers, Library, Settings, Sun } from "lucide-react";
import { NavbarCat } from "../CartoonCats";

export type NavTab = "workspace" | "library" | "flashcards" | "analytics" | "settings";

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  streakDays: number;
  studiedToday: boolean;
  onOpenCalendar: () => void;
  ankiConnected: boolean;
}

export function Navbar({
  activeTab,
  onSelectTab,
  streakDays,
  studiedToday,
  onOpenCalendar,
  ankiConnected,
}: NavbarProps) {
  const navItems: Array<{ id: NavTab; label: string; icon: typeof BookOpen }> = [
    { id: "workspace", label: "Luyện Dịch", icon: BookOpen },
    { id: "library", label: "Kho Bài Học", icon: Library },
    { id: "flashcards", label: "Ôn Tập & Anki", icon: Layers },
    { id: "analytics", label: "Thống Kê", icon: BarChart3 },
    { id: "settings", label: "Cài Đặt", icon: Settings },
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

        <nav className="nav-tabs" aria-label="Điều hướng chính">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className="nav-tab"
                aria-current={isActive ? "page" : undefined}
                onClick={() => onSelectTab(item.id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            className={`btn ${studiedToday ? "btn-amber" : "btn-outline"}`}
            style={{ padding: "5px 12px", fontSize: "0.82rem", borderRadius: "var(--radius-pill)" }}
            title="Mở tờ lịch Streak học tập"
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
        </div>
      </div>
    </header>
  );
}
