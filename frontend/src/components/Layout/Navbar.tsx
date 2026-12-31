import { useEffect, useRef, useState } from "react";
import { MotionConfig, motion } from "motion/react";
import { christmasMusic, type MusicPlayerState } from "../../audio/christmasMusicEngine";
import type { Theme } from "../../hooks/useTheme";
import type { AuthUser } from "../../types";
import { spawnNeonRipple } from "../../utils/interactiveEffects";

export type NavTab =
  | "workspace"
  | "speaking"
  | "dictation"
  | "cloze"
  | "shadowing"
  | "translate"
  | "library"
  | "flashcards"
  | "analytics"
  | "profile"
  | "settings";

export interface NavItemDef {
  id: NavTab;
  label: string;
  icon: string;
  description?: string;
  badge?: string;
}

export interface NavGroupDef {
  title: string;
  items: NavItemDef[];
}

export const NAV_GROUPS: NavGroupDef[] = [
  {
    title: "LUYỆN TẬP",
    items: [
      {
        id: "workspace",
        label: "Luyện Dịch",
        icon: "translate",
        description: "Chu trình D2R Việt → Anh (~150 từ)",
      },
      {
        id: "speaking",
        label: "Luyện Nói",
        icon: "record_voice_over",
        description: "Hội thoại tiếng Anh cùng AI",
      },
      {
        id: "dictation",
        label: "Nghe Chép",
        icon: "hearing",
        description: "Nghe và gõ lại từng câu đã dịch",
      },
      {
        id: "cloze",
        label: "Cloze Sprint",
        icon: "edit_note",
        description: "Đục lỗ phản xạ 3 kỹ năng",
      },
      {
        id: "shadowing",
        label: "Shadowing",
        icon: "graphic_eq",
        description: "Nói lặp & chế độ rảnh tay",
      },
    ],
  },
  {
    title: "KHO & CÔNG CỤ",
    items: [
      {
        id: "translate",
        label: "Dịch Nhanh",
        icon: "bolt",
        description: "Dịch Việt ↔ Anh tức thì",
      },
      {
        id: "library",
        label: "Kho Bài Học",
        icon: "library_books",
        description: "Kệ sách bài dịch & nguồn RSS",
      },
      {
        id: "flashcards",
        label: "Ôn Tập & Thẻ Nhớ",
        icon: "style",
        description: "Kho thẻ từ vựng đồng bộ Anki & Supabase",
        badge: "FSRS",
      },
    ],
  },
  {
    title: "TIẾN ĐỘ & HỆ THỐNG",
    items: [
      {
        id: "analytics",
        label: "Thống Kê",
        icon: "bar_chart",
        description: "Tiến độ, bản đồ lỗi & Drill vá lỗ hổng",
      },
      {
        id: "profile",
        label: "Hồ Sơ & Thành Tựu",
        icon: "military_tech",
        description: "Cấp độ, XP và tủ huy hiệu học tập",
      },
      {
        id: "settings",
        label: "Cài Đặt",
        icon: "settings",
        description: "API Key, AnkiConnect & Supabase",
      },
    ],
  },
];

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onGoHome: () => void;
  ankiConnected: boolean;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const SIDEBAR_COLLAPSED_KEY = "dt_sidebar_collapsed";

function getInitialCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
}

function getInitials(name?: string, email?: string): string {
  const src = (name || email || "DT").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export function Navbar({
  activeTab,
  onSelectTab,
  onGoHome,
  ankiConnected,
  user,
  onOpenAuth,
  onLogout,
  mobileOpen,
  onCloseMobile,
}: NavbarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(getInitialCollapsed);
  const mobileDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Ignore storage errors
    }
  }, [collapsed]);

  useEffect(() => {
    const dlg = mobileDialogRef.current;
    if (!dlg) return;
    if (mobileOpen && !dlg.open) {
      dlg.showModal();
    } else if (!mobileOpen && dlg.open) {
      dlg.close();
    }
  }, [mobileOpen]);

  const handleSelect = (tab: NavTab) => {
    onSelectTab(tab);
    onCloseMobile();
  };

  const renderNavItem = (item: NavItemDef, isCollapsed: boolean) => {
    const isActive = activeTab === item.id;
    return (
      <motion.button
        key={item.id}
        type="button"
        aria-current={isActive ? "page" : undefined}
        title={isCollapsed ? item.label : undefined}
        aria-label={isCollapsed ? item.label : undefined}
        whileTap={{ scale: 0.98 }}
        onClick={(e) => {
          spawnNeonRipple(e);
          handleSelect(item.id);
        }}
        className={`ripple-host group relative flex items-center ${
          isCollapsed ? "justify-center px-0 py-2.5" : "justify-between gap-2 px-3 py-2"
        } w-full rounded-lg font-label text-label-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
          isActive
            ? "bg-light-primary/12 dark:bg-dark-primary/18 text-light-primary dark:text-dark-primary font-semibold"
            : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface"
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <span
            className="material-symbols-outlined text-[20px] shrink-0"
            style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            {item.icon}
          </span>
          {!isCollapsed && <span className="truncate">{item.label}</span>}
        </span>

        {item.badge && !isCollapsed && (
          <span
            className={`px-1.5 py-0.5 rounded font-mono text-[11px] shrink-0 ${
              isActive
                ? "bg-light-primary/15 dark:bg-dark-primary/25 text-light-primary dark:text-dark-primary"
                : "bg-light-surface-container-low dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
            }`}
            title={
              item.id === "flashcards"
                ? ankiConnected
                  ? "AnkiConnect đã kết nối"
                  : "AnkiConnect chưa mở"
                : undefined
            }
          >
            {item.badge}
          </span>
        )}
      </motion.button>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      {/* Stitch Scalable Categorized Left Sidebar (Desktop) */}
      <aside
        aria-label="Thanh điều hướng dọc"
        className={`hidden lg:flex flex-col justify-between shrink-0 sticky top-0 h-screen z-30 bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-xl border-r border-light-outline-variant/80 dark:border-dark-outline-variant/70 transition-[width] duration-200 ease-out ${
          collapsed ? "w-[78px]" : "w-[260px]"
        }`}
      >
        <div className="flex flex-col gap-5 px-3.5 py-5 overflow-y-auto overflow-x-hidden">
          {/* Brand Header + Collapse Toggle */}
          <div
            className={`flex items-center ${
              collapsed ? "flex-col gap-2.5" : "justify-between gap-2 px-1"
            }`}
          >
            <button
              type="button"
              onClick={onGoHome}
              title="Về Trang Chủ giới thiệu"
              className="flex items-center gap-2.5 min-w-0 text-left focus-visible:outline-none group"
            >
              <div className="w-9 h-9 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-sm shrink-0 transition-transform duration-200 group-hover:scale-105">
                <span
                  className="material-symbols-outlined text-[20px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  translate
                </span>
              </div>
              {!collapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface leading-tight truncate font-bold">
                    DailyTranslate
                  </span>
                  <span className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                    Luyện dịch mỗi ngày
                  </span>
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((prev) => !prev)}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
              title={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
              className="p-1.5 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {collapsed ? "dock_to_left" : "dock_to_right"}
              </span>
            </button>
          </div>

          {/* 3 Categorized Navigation Groups */}
          <nav aria-label="Điều hướng chính" className="flex flex-col gap-5">
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="flex flex-col gap-1">
                {!collapsed && (
                  <p className="px-3 mb-1 font-label text-[11px] font-semibold tracking-wider text-light-on-surface-variant/75 dark:text-dark-on-surface-variant/75">
                    {group.title}
                  </p>
                )}
                {group.items.map((item) => renderNavItem(item, collapsed))}
              </div>
            ))}
          </nav>
        </div>

        {/* Bottom Account Section */}
        <div className="p-3.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          {user ? (
            <div
              className={`flex items-center ${
                collapsed ? "flex-col gap-2" : "justify-between gap-2"
              } px-1`}
            >
              <button
                type="button"
                onClick={() => handleSelect("profile")}
                title="Mở Hồ Sơ & Thành Tựu"
                className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 transition-opacity"
              >
                <div className="w-9 h-9 rounded-full bg-light-primary/15 dark:bg-dark-primary/20 border border-light-primary/30 dark:border-dark-primary/40 text-light-primary dark:text-dark-primary font-label text-label-sm font-bold flex items-center justify-center shrink-0">
                  {getInitials(user.full_name, user.email)}
                </div>
                {!collapsed && (
                  <div className="min-w-0">
                    <p className="font-label text-label-sm font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                      {user.full_name}
                    </p>
                    <p className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {user.email}
                    </p>
                  </div>
                )}
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="p-1.5 rounded-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-error-container/50 dark:hover:bg-dark-error-container/40 hover:text-light-error dark:hover:text-dark-error transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[19px]" aria-hidden="true">
                  logout
                </span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              title="Đăng nhập / Đăng ký"
              className={`w-full flex items-center justify-center gap-2 ${
                collapsed ? "px-0 py-2.5" : "px-3 py-2.5"
              } rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm shadow-sm hover:opacity-95 transition-opacity`}
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                login
              </span>
              {!collapsed && <span>Đăng nhập / Đăng ký</span>}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      <dialog
        ref={mobileDialogRef}
        aria-label="Menu điều hướng"
        onCancel={(e) => {
          e.preventDefault();
          onCloseMobile();
        }}
        onClick={(e) => {
          if (e.target === mobileDialogRef.current) onCloseMobile();
        }}
        className="lg:hidden m-0 mr-auto h-full max-h-none w-[285px] max-w-[85vw] rounded-none rounded-r-2xl border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-4 text-light-on-surface dark:text-dark-on-surface shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <div className="flex items-center justify-between mb-5">
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onGoHome();
            }}
            title="Về Trang Chủ giới thiệu"
            className="flex items-center gap-2.5 text-left focus-visible:outline-none"
          >
            <div className="w-9 h-9 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center">
              <span
                className="material-symbols-outlined text-[20px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                translate
              </span>
            </div>
            <div>
              <div className="font-headline text-title-md font-bold">DailyTranslate</div>
              <div className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Về Trang Chủ
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Đóng menu"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <nav aria-label="Điều hướng di động" className="flex flex-col gap-5 overflow-y-auto pb-4">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-1">
              <p className="px-3 mb-1 font-label text-[11px] font-semibold tracking-wider text-light-on-surface-variant/75 dark:text-dark-on-surface-variant/75">
                {group.title}
              </p>
              {group.items.map((item) => renderNavItem(item, false))}
            </div>
          ))}
        </nav>

        <div className="mt-4 pt-4 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-label text-label-sm font-semibold truncate">{user.full_name}</div>
                <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onLogout();
                }}
                className="px-3 py-1.5 rounded-lg border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-error dark:text-dark-error"
              >
                Đăng xuất
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenAuth();
              }}
              className="w-full py-2.5 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md"
            >
              Đăng nhập / Đăng ký
            </button>
          )}
        </div>
      </dialog>
    </MotionConfig>
  );
}

interface TopUtilityBarProps {
  onOpenMobileMenu: () => void;
  onOpenQuickJump: () => void;
  onGoHome: () => void;
  streakDays: number;
  studiedToday: boolean;
  onOpenCalendar: () => void;
  ankiConnected: boolean;
  theme: Theme;
  onToggleTheme: () => void;
}

export function TopUtilityBar({
  onOpenMobileMenu,
  onOpenQuickJump,
  onGoHome,
  streakDays,
  studiedToday,
  onOpenCalendar,
  ankiConnected,
  theme,
  onToggleTheme,
}: TopUtilityBarProps) {
  const [musicState, setMusicState] = useState<MusicPlayerState>(() => christmasMusic.getState());

  useEffect(() => christmasMusic.subscribe(setMusicState), []);

  return (
    <header className="sticky top-0 z-20 w-full bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/90 backdrop-blur-xl border-b border-light-outline-variant/80 dark:border-dark-outline-variant/70 px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3">
      {/* Left: Mobile Menu Trigger + Quick Search (⌘K) */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Mở menu điều hướng"
          className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface dark:text-dark-on-surface shrink-0"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            menu
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenQuickJump}
          className="flex items-center justify-between gap-4 px-3 py-1.5 rounded-lg bg-light-surface-container-low/70 dark:bg-dark-surface-container-high/60 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant transition-colors w-full max-w-[320px] min-w-0"
        >
          <span className="flex items-center gap-2 font-body text-body-md sm:text-label-lg truncate">
            <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
              search
            </span>
            <span className="truncate">Tìm nhanh trang hoặc bài học...</span>
          </span>
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant font-mono text-[11px] shrink-0">
            ⌘K
          </kbd>
        </button>
      </div>

      {/* Right: Utility Cluster */}
      <div className="flex items-center gap-2 shrink-0">
        {/* Back to Landing Home Page */}
        <button
          type="button"
          onClick={onGoHome}
          title="Về Trang Chủ giới thiệu"
          aria-label="Về Trang Chủ giới thiệu"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/60 dark:hover:border-dark-primary/60 hover:text-light-primary dark:hover:text-dark-primary font-label text-label-sm transition-colors"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
            home
          </span>
          <span className="hidden md:inline">Trang Chủ</span>
        </button>

        {/* Compact Background Music Pill */}
        <button
          type="button"
          onClick={() => christmasMusic.togglePlay()}
          title={musicState.isPlaying ? "Tạm dừng nhạc nền" : "Phát nhạc nền tập trung"}
          aria-label={musicState.isPlaying ? "Tạm dừng nhạc nền" : "Phát nhạc nền tập trung"}
          className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container-high border border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/50 font-label text-label-sm transition-colors"
        >
          <span
            className={`material-symbols-outlined text-[16px] text-light-primary dark:text-dark-primary ${
              musicState.isPlaying ? "animate-pulse" : ""
            }`}
            aria-hidden="true"
          >
            {musicState.isPlaying ? "pause" : "music_note"}
          </span>
          <span className="hidden md:inline">Nhạc nền</span>
        </button>

        {/* Study Streak Pill */}
        <button
          type="button"
          data-streak-trigger=""
          onClick={onOpenCalendar}
          title="Mở lịch điểm danh thói quen học tập"
          className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1.5 rounded-full border font-label text-label-sm tabular-nums transition-colors ${
            studiedToday
              ? "bg-amber-500/15 border-amber-500/35 text-amber-700 dark:text-amber-300"
              : "bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-secondary dark:text-dark-tertiary"
          }`}
        >
          <span
            className="material-symbols-outlined text-[16px]"
            style={{ fontVariationSettings: "'FILL' 1" }}
            aria-hidden="true"
          >
            local_fire_department
          </span>
          <span>{streakDays} ngày</span>
        </button>

        {/* Anki Status Pill */}
        <span
          title={ankiConnected ? "AnkiConnect đã kết nối" : "AnkiConnect chưa mở"}
          className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full font-label text-label-sm border ${
            ankiConnected
              ? "bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
              : "bg-light-surface-container-low dark:bg-dark-surface-container-high border-light-outline-variant/70 dark:border-dark-outline-variant/70 text-light-on-surface-variant dark:text-dark-on-surface-variant"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              ankiConnected ? "bg-emerald-500" : "bg-light-outline dark:bg-dark-outline"
            }`}
          />
          <span>{ankiConnected ? "Anki: Sẵn sàng" : "Anki"}</span>
        </span>

        {/* Theme Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
          title={theme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
          className="w-9 h-9 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface transition-colors"
        >
          <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
            {theme === "dark" ? "light_mode" : "dark_mode"}
          </span>
        </button>
      </div>
    </header>
  );
}
