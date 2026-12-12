import { useState } from "react";
import { MotionConfig, motion } from "motion/react";
import type { Theme } from "../../hooks/useTheme";
import { spawnNeonRipple } from "../../utils/interactiveEffects";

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

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: string }> = [
  { id: "workspace", label: "Luyện Dịch", icon: "edit_note" },
  { id: "library", label: "Kho Bài Học", icon: "menu_book" },
  { id: "flashcards", label: "Ôn Tập & Thẻ Nhớ", icon: "style" },
  { id: "analytics", label: "Thống Kê", icon: "bar_chart" },
  { id: "settings", label: "Cài Đặt", icon: "settings" },
];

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
  const [hoveredTab, setHoveredTab] = useState<NavTab | null>(null);
  const [hoveredMobileTab, setHoveredMobileTab] = useState<NavTab | null>(null);

  const renderNavItem = (
    item: { id: NavTab; label: string; icon: string },
    variant: "desktop" | "mobile"
  ) => {
    const isActive = activeTab === item.id;
    const isHovered =
      variant === "desktop" ? hoveredTab === item.id : hoveredMobileTab === item.id;

    return (
      <motion.button
        key={`${variant}-${item.id}`}
        type="button"
        aria-current={isActive ? "page" : undefined}
        whileTap={{ scale: 0.96 }}
        onMouseEnter={() =>
          variant === "desktop" ? setHoveredTab(item.id) : setHoveredMobileTab(item.id)
        }
        onFocus={() =>
          variant === "desktop" ? setHoveredTab(item.id) : setHoveredMobileTab(item.id)
        }
        onClick={(e) => {
          spawnNeonRipple(e);
          onSelectTab(item.id);
        }}
        className={`ripple-host relative inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full font-label text-label-sm shrink-0 whitespace-nowrap transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary ${
          isActive
            ? "text-white"
            : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface"
        }`}
      >
        {/* Sliding glass hover pill */}
        {isHovered && !isActive && (
          <motion.span
            layoutId={`navbar-hover-pill-${variant}`}
            transition={{ type: "spring", stiffness: 460, damping: 34, mass: 0.7 }}
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-light-surface-container-low/95 dark:bg-dark-surface-container-high/90 border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm"
          />
        )}

        {/* Sliding active neon gradient pill */}
        {isActive && (
          <motion.span
            layoutId={`navbar-active-pill-${variant}`}
            transition={{ type: "spring", stiffness: 400, damping: 30, mass: 0.85 }}
            aria-hidden="true"
            className="absolute inset-0 rounded-full neon-gradient-btn shadow-sm"
          />
        )}

        <motion.span
          className="relative z-10 inline-flex items-center"
          animate={isActive ? { scale: 1.08 } : { scale: 1 }}
          transition={{ type: "spring", stiffness: 420, damping: 24 }}
        >
          <span className="material-symbols-outlined text-label-lg" aria-hidden="true">
            {item.icon}
          </span>
        </motion.span>
        <span className="relative z-10">{item.label}</span>

        {item.id === "flashcards" && (
          <span
            className={`relative z-10 inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-label text-label-sm border ${
              isActive
                ? "bg-light-surface-container-lowest/90 dark:bg-dark-surface-container-lowest/90 border-transparent text-light-primary dark:text-dark-primary"
                : ankiConnected
                  ? "bg-light-surface-container-low dark:bg-dark-surface-container border-light-outline-variant dark:border-dark-outline-variant text-light-primary dark:text-dark-primary"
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
            <span>{ankiConnected ? "Sẵn sàng" : "Chưa mở"}</span>
          </span>
        )}
      </motion.button>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <header className="sticky top-0 z-30 bg-light-surface/95 dark:bg-dark-surface/95 backdrop-blur-md border-b border-light-outline-variant dark:border-dark-outline-variant">
        <div className="max-w-[1280px] mx-auto px-gutter-md sm:px-page-margin h-16 flex items-center justify-between gap-gutter-md">
          {/* Brand */}
          <button
            type="button"
            onClick={() => onSelectTab("workspace")}
            className="flex items-center gap-gutter-sm shrink-0 text-left focus:outline-none group"
          >
            <div className="w-9 h-9 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shadow-sm transition-transform duration-200 group-hover:scale-105">
              <span
                className="material-symbols-outlined text-title-lg"
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                translate
              </span>
            </div>
            <div className="flex flex-col">
              <span className="font-headline text-title-lg text-light-on-surface dark:text-dark-on-surface leading-none">
                DailyTranslate
              </span>
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Luyện dịch mỗi ngày
              </span>
            </div>
          </button>

          {/* Desktop 5-Area Navigation with Smooth Sliding Pill */}
          <nav
            aria-label="Điều hướng chính"
            onMouseLeave={() => setHoveredTab(null)}
            className="hidden lg:flex items-center gap-1 p-1 rounded-full bg-light-surface-container-low/65 dark:bg-dark-surface-container-low/70 border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
          >
            {NAV_ITEMS.map((item) => renderNavItem(item, "desktop"))}
          </nav>

          {/* Streak + Theme Toggle */}
          <div className="flex items-center gap-gutter-sm shrink-0">
            <motion.button
              type="button"
              data-streak-trigger=""
              whileHover={{ y: -2, scale: 1.03 }}
              whileTap={{ scale: 0.95 }}
              onClick={(e) => {
                spawnNeonRipple(e);
                onOpenCalendar();
              }}
              title="Mở lịch điểm danh thói quen học tập"
              className={`ripple-host inline-flex items-center gap-gutter-xs px-3 py-1.5 rounded-full border font-label text-label-sm shadow-sm transition-colors duration-state-change ${
                studiedToday
                  ? "bg-light-secondary/10 dark:bg-dark-secondary/15 border-light-secondary/40 dark:border-dark-secondary/45 text-light-secondary dark:text-dark-secondary"
                  : "bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-light-outline-variant dark:border-dark-outline-variant text-light-secondary dark:text-dark-secondary"
              }`}
            >
              <span
                className={`${studiedToday ? "pulse-dot " : ""}material-symbols-outlined text-label-lg`}
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                local_fire_department
              </span>
              <span className="tabular-nums">{streakDays} ngày</span>
            </motion.button>

            <motion.button
              type="button"
              whileHover={{ y: -2, rotate: 12 }}
              whileTap={{ scale: 0.92 }}
              onClick={(e) => {
                spawnNeonRipple(e);
                onToggleTheme();
              }}
              aria-label={theme === "dark" ? "Chuyển sang giao diện Sáng" : "Chuyển sang giao diện Tối"}
              title={theme === "dark" ? "Giao diện Sáng" : "Giao diện Tối"}
              className="ripple-host inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-tertiary shadow-sm transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                {theme === "dark" ? "light_mode" : "dark_mode"}
              </span>
            </motion.button>
          </div>
        </div>

        {/* Mobile / Tablet Navigation Bar with Smooth Sliding Pill */}
        <nav
          aria-label="Điều hướng di động"
          onMouseLeave={() => setHoveredMobileTab(null)}
          className="lg:hidden border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60 px-gutter-md py-2 flex items-center gap-1.5 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => renderNavItem(item, "mobile"))}
        </nav>
      </header>
    </MotionConfig>
  );
}
