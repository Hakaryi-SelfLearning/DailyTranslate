import { useEffect, useRef, useState } from "react";
import { MotionConfig, motion } from "motion/react";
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
  | "settings";

interface NavbarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  streakDays: number;
  studiedToday: boolean;
  onOpenCalendar: () => void;
  ankiConnected: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

const SIDEBAR_COLLAPSED_KEY = "dt_sidebar_collapsed";

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: string }> = [
  { id: "workspace", label: "Luyện Dịch", icon: "edit_note" },
  { id: "speaking", label: "Luyện Nói", icon: "record_voice_over" },
  { id: "dictation", label: "Nghe Chép", icon: "hearing" },
  { id: "cloze", label: "Cloze Sprint", icon: "quiz" },
  { id: "shadowing", label: "Shadowing", icon: "spatial_audio_off" },
  { id: "translate", label: "Dịch Nhanh", icon: "bolt" },
  { id: "library", label: "Kho Bài Học", icon: "menu_book" },
  { id: "flashcards", label: "Ôn Tập & Thẻ Nhớ", icon: "style" },
  { id: "analytics", label: "Thống Kê", icon: "bar_chart" },
  { id: "settings", label: "Cài Đặt", icon: "settings" },
];

function getInitialCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === "true";
  } catch {
    return false;
  }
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
  user,
  onOpenAuth,
  onLogout,
}: NavbarProps) {
  const [collapsed, setCollapsed] = useState<boolean>(getInitialCollapsed);
  const [hoveredTab, setHoveredTab] = useState<NavTab | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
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
    setMobileOpen(false);
  };

  const renderNavItem = (
    item: { id: NavTab; label: string; icon: string },
    isCollapsed: boolean,
    variant: "desktop" | "mobile"
  ) => {
    const isActive = activeTab === item.id;
    const isHovered = variant === "desktop" && hoveredTab === item.id;

    return (
      <motion.button
        key={`${variant}-${item.id}`}
        type="button"
        aria-current={isActive ? "page" : undefined}
        title={isCollapsed ? item.label : undefined}
        aria-label={isCollapsed ? item.label : undefined}
        whileTap={{ scale: 0.97 }}
        onMouseEnter={() => variant === "desktop" && setHoveredTab(item.id)}
        onFocus={() => variant === "desktop" && setHoveredTab(item.id)}
        onClick={(e) => {
          spawnNeonRipple(e);
          handleSelect(item.id);
        }}
        className={`ripple-host group relative flex items-center ${
          isCollapsed ? "justify-center px-0 py-2.5" : "justify-between gap-2 px-3 py-2.5"
        } w-full rounded-xl font-label text-label-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
          isActive
            ? "text-white"
            : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
        }`}
      >
        {isHovered && !isActive && (
          <motion.span
            layoutId={`sidebar-hover-pill-${variant}`}
            transition={{ type: "spring", stiffness: 460, damping: 34, mass: 0.7 }}
            aria-hidden="true"
            className="absolute inset-0 rounded-xl bg-light-surface-container-low/95 dark:bg-dark-surface-container-high/85 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm"
          />
        )}

        {isActive && (
          <motion.span
            layoutId={`sidebar-active-pill-${variant}`}
            transition={{ type: "spring", stiffness: 400, damping: 30, mass: 0.85 }}
            aria-hidden="true"
            className="absolute inset-0 rounded-xl neon-gradient-btn shadow-sm"
          />
        )}

        <span className="relative z-10 flex items-center gap-2.5 min-w-0">
          <span
            className="material-symbols-outlined text-[20px] shrink-0"
            style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}
            aria-hidden="true"
          >
            {item.icon}
          </span>
          {!isCollapsed && <span className="truncate">{item.label}</span>}
        </span>

        {item.id === "flashcards" && !isCollapsed && (
          <span
            className={`relative z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label text-label-sm border shrink-0 ${
              isActive
                ? "bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-lowest/90 border-transparent text-light-primary dark:text-dark-primary"
                : "bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface-variant dark:text-dark-on-surface-variant"
            }`}
            title={
              ankiConnected
                ? "Ứng dụng thẻ nhớ Anki đã sẵn sàng"
                : "Ứng dụng thẻ nhớ Anki chưa mở"
            }
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                ankiConnected
                  ? "pulse-dot bg-light-primary dark:bg-dark-primary"
                  : "bg-light-outline dark:bg-dark-outline"
              }`}
            />
            <span>{ankiConnected ? "Sẵn sàng" : "Anki"}</span>
          </span>
        )}

        {item.id === "flashcards" && isCollapsed && (
          <span
            aria-hidden="true"
            className={`relative z-10 -ml-1.5 -mt-3 w-2 h-2 rounded-full ${
              ankiConnected
                ? "bg-light-primary dark:bg-dark-primary"
                : "bg-light-outline dark:bg-dark-outline"
            }`}
          />
        )}
      </motion.button>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      {/* Desktop Collapsible Vertical Sidebar */}
      <aside
        aria-label="Thanh điều hướng dọc"
        className={`hidden lg:flex flex-col justify-between shrink-0 sticky top-0 h-screen z-30 bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-low/85 backdrop-blur-xl border-r border-light-outline-variant/80 dark:border-dark-outline-variant/70 transition-[width] duration-200 ease-out ${
          collapsed ? "w-[76px]" : "w-[260px]"
        }`}
      >
        <div className="flex flex-col gap-5 p-3.5 overflow-y-auto overflow-x-hidden">
          {/* Brand Header + Collapse Toggle */}
          <div
            className={`flex items-center ${
              collapsed ? "flex-col gap-2.5" : "justify-between gap-2"
            } pt-1`}
          >
            <button
              type="button"
              onClick={() => onSelectTab("workspace")}
              title="DailyTranslate — Luyện dịch mỗi ngày"
              className="flex items-center gap-2.5 min-w-0 text-left focus-visible:outline-none group"
            >
              <div className="w-10 h-10 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-sm shrink-0 transition-transform duration-200 group-hover:scale-105">
                <span
                  className="material-symbols-outlined text-[22px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  translate
                </span>
              </div>
              {!collapsed && (
                <div className="flex flex-col min-w-0">
                  <span className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface leading-tight truncate">
                    DailyTranslate
                  </span>
                  <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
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
              className="w-8 h-8 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors shrink-0"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {collapsed ? "chevron_right" : "chevron_left"}
              </span>
            </button>
          </div>

          {/* 6 Navigation Items */}
          <nav
            aria-label="Điều hướng chính"
            onMouseLeave={() => setHoveredTab(null)}
            className="flex flex-col gap-1.5"
          >
            {NAV_ITEMS.map((item) => renderNavItem(item, collapsed, "desktop"))}
          </nav>
        </div>

        {/* Bottom Utility Controls: Streak & Theme Toggle */}
        <div className="p-3.5 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 flex flex-col gap-2">
          <motion.button
            type="button"
            data-streak-trigger=""
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.97 }}
            onClick={(e) => {
              spawnNeonRipple(e);
              onOpenCalendar();
            }}
            title="Mở lịch điểm danh thói quen học tập"
            className={`ripple-host flex items-center ${
              collapsed ? "justify-center px-0 py-2" : "justify-between px-3 py-2"
            } rounded-xl border font-label text-label-sm shadow-sm transition-colors ${
              studiedToday
                ? "bg-light-secondary/10 dark:bg-dark-secondary/15 border-light-secondary/40 dark:border-dark-secondary/45 text-light-secondary dark:text-dark-secondary"
                : "bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-secondary dark:text-dark-tertiary"
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className={`${studiedToday ? "pulse-dot " : ""}material-symbols-outlined text-[20px] shrink-0`}
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                local_fire_department
              </span>
              {!collapsed && <span className="tabular-nums truncate">{streakDays} ngày</span>}
            </span>
            {!collapsed && (
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant font-normal">
                Chuỗi học
              </span>
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.97 }}
            onClick={(e) => {
              spawnNeonRipple(e);
              onToggleTheme();
            }}
            aria-label={theme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
            title={theme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
            className={`ripple-host flex items-center ${
              collapsed ? "justify-center px-0 py-2" : "justify-between px-3 py-2"
            } rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/50 dark:hover:border-dark-primary/50 transition-colors`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span
                className="material-symbols-outlined text-[19px] text-light-primary dark:text-dark-tertiary shrink-0"
                aria-hidden="true"
              >
                {theme === "dark" ? "dark_mode" : "light_mode"}
              </span>
              {!collapsed && (
                <span className="font-body text-body-md truncate">
                  {theme === "dark" ? "Giao diện tối" : "Giao diện sáng"}
                </span>
              )}
            </span>
            {!collapsed && (
              <span
                aria-hidden="true"
                className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
                  theme === "dark"
                    ? "bg-dark-primary-container"
                    : "bg-light-outline-variant"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform duration-200 mt-0.5 ${
                    theme === "dark" ? "translate-x-4" : "translate-x-0.5"
                  }`}
                />
              </span>
            )}
          </motion.button>

          {user ? (
            <div
              className={`flex items-center ${
                collapsed ? "flex-col gap-1.5" : "justify-between gap-2 px-2.5 py-2"
              } rounded-xl bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  title={`${user.full_name} (${user.email})`}
                  className="w-7 h-7 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center font-label text-label-sm font-bold shrink-0"
                >
                  {(user.full_name || user.email || "U").slice(0, 1).toUpperCase()}
                </div>
                {!collapsed && (
                  <div className="min-w-0">
                    <div className="font-label text-label-sm text-light-on-surface dark:text-dark-on-surface truncate">
                      {user.full_name}
                    </div>
                    <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {user.email}
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Đăng xuất"
                aria-label="Đăng xuất"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-error dark:hover:text-dark-error hover:bg-light-error-container/40 dark:hover:bg-dark-error-container/40 transition-colors shrink-0"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  logout
                </span>
              </button>
            </div>
          ) : (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={(e) => {
                spawnNeonRipple(e);
                onOpenAuth();
              }}
              title="Đăng nhập hoặc đăng ký tài khoản"
              aria-label="Đăng nhập"
              className={`ripple-host flex items-center ${
                collapsed ? "justify-center px-0 py-2" : "justify-center gap-2 px-3 py-2"
              } rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-md shadow-sm hover:opacity-95 transition-opacity`}
            >
              <span className="material-symbols-outlined text-[18px] shrink-0" aria-hidden="true">
                login
              </span>
              {!collapsed && <span>Đăng nhập</span>}
            </motion.button>
          )}
        </div>
      </aside>

      {/* Mobile / Tablet Top Header + Slide-in Navigation Drawer */}
      <header className="lg:hidden sticky top-0 z-30 bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-md border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="px-gutter-md h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Mở menu điều hướng"
              aria-expanded={mobileOpen}
              className="w-9 h-9 rounded-lg flex items-center justify-center bg-light-surface-container-low dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                menu
              </span>
            </button>
            <button
              type="button"
              onClick={() => onSelectTab("workspace")}
              className="flex items-center gap-2 text-left"
            >
              <div className="w-8 h-8 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center">
                <span
                  className="material-symbols-outlined text-[18px]"
                  style={{ fontVariationSettings: "'FILL' 1" }}
                  aria-hidden="true"
                >
                  translate
                </span>
              </div>
              <span className="font-headline text-title-md text-light-on-surface dark:text-dark-on-surface">
                DailyTranslate
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-streak-trigger=""
              onClick={onOpenCalendar}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-secondary dark:text-dark-tertiary font-label text-label-sm"
            >
              <span
                className="material-symbols-outlined text-[16px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                local_fire_department
              </span>
              <span className="tabular-nums">{streakDays}</span>
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
              className="w-9 h-9 rounded-full flex items-center justify-center border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-tertiary"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                {theme === "dark" ? "light_mode" : "dark_mode"}
              </span>
            </button>
            {user ? (
              <button
                type="button"
                onClick={onLogout}
                title={`Đăng xuất (${user.full_name})`}
                aria-label="Đăng xuất"
                className="w-9 h-9 rounded-full flex items-center justify-center border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low text-light-on-surface dark:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  logout
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3 py-1.5 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm"
              >
                Đăng nhập
              </button>
            )}
          </div>
        </div>
      </header>

      <dialog
        ref={mobileDialogRef}
        aria-label="Menu điều hướng"
        onCancel={(e) => {
          e.preventDefault();
          setMobileOpen(false);
        }}
        onClick={(e) => {
          if (e.target === mobileDialogRef.current) {
            setMobileOpen(false);
          }
        }}
        className="lg:hidden m-0 mr-auto h-full max-h-none w-[280px] max-w-[85vw] rounded-none rounded-r-2xl border-r border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-lowest dark:bg-dark-surface-container-low p-4 text-light-on-surface dark:text-dark-on-surface shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center">
              <span
                className="material-symbols-outlined text-[20px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                translate
              </span>
            </div>
            <div>
              <div className="font-headline text-title-md">DailyTranslate</div>
              <div className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Luyện dịch mỗi ngày
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng menu"
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high"
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>

        <nav aria-label="Điều hướng di động" className="flex flex-col gap-1.5">
          {NAV_ITEMS.map((item) => renderNavItem(item, false, "mobile"))}
        </nav>

        <div className="mt-6 pt-4 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="font-label text-label-sm truncate">{user.full_name}</div>
                <div className="text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                  {user.email}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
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
                setMobileOpen(false);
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
