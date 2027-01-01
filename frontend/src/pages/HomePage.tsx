import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import type { NavTab } from "../components/Layout/Navbar";
import { InteractiveD2RShowcase } from "../components/Landing/InteractiveD2RShowcase";
import { Tilt3DCard } from "../components/Landing/Tilt3DCard";

interface HomePageProps {
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onEnterApp: (tab?: NavTab) => void;
  isLoggedIn?: boolean;
}

interface StudioCard {
  tab: NavTab;
  icon: string;
  title: string;
  desc: string;
  tint: string;
  iconColor: string;
}

const STUDIOS: StudioCard[] = [
  {
    tab: "workspace",
    icon: "translate",
    title: "Luyện Dịch D2R",
    desc: "Chu trình Draft – Diagnose – Revise – Reflect với chấm điểm AI MQM chi tiết từng lỗi ngữ pháp và sắc thái.",
    tint: "bg-light-primary/10 dark:bg-dark-primary/15",
    iconColor: "text-light-primary dark:text-dark-primary",
  },
  {
    tab: "speaking",
    icon: "record_voice_over",
    title: "Luyện Nói AI",
    desc: "Hội thoại theo chủ đề bài dịch, AI phản hồi tự nhiên và chấm điểm phát âm, độ trôi chảy sau mỗi 3 câu.",
    tint: "bg-emerald-500/15 dark:bg-emerald-400/15",
    iconColor: "text-emerald-700 dark:text-emerald-300",
  },
  {
    tab: "dictation",
    icon: "hearing",
    title: "Nghe Chép Chính Tả",
    desc: "Dictation rút trực tiếp từ bài bạn đã dịch, có tự lặp lại và chế độ che sao từng từ giúp rèn tai nghe chuẩn xác.",
    tint: "bg-amber-500/15 dark:bg-amber-400/15",
    iconColor: "text-amber-700 dark:text-amber-300",
  },
  {
    tab: "cloze",
    icon: "bolt",
    title: "Cloze Sprint",
    desc: "Đục lỗ phản xạ Đọc / Nghe / Nói kiểu Clozemaster với giải nghĩa cả 4 đáp án nhiễu ngay trong ngữ cảnh.",
    tint: "bg-sky-500/15 dark:bg-sky-400/15",
    iconColor: "text-sky-700 dark:text-sky-300",
  },
  {
    tab: "shadowing",
    icon: "headphones",
    title: "Shadowing Rảnh Tay",
    desc: "Nói nhại chế độ Tập trung (kiểm tra khớp từ) & Rảnh tay kiểu Glossika, luyện ngữ điệu mọi lúc mọi nơi.",
    tint: "bg-teal-500/15 dark:bg-teal-400/15",
    iconColor: "text-teal-700 dark:text-teal-300",
  },
  {
    tab: "flashcards",
    icon: "style",
    title: "Thẻ Nhớ Anki FSRS & Từ Đã Biết",
    desc: "Tự động lưu collocation, lọc bỏ từ đã biết khi gợi ý và đồng bộ hai chiều lên Anki FSRS & Supabase.",
    tint: "bg-rose-500/12 dark:bg-rose-400/15",
    iconColor: "text-rose-700 dark:text-rose-300",
  },
  {
    tab: "translate",
    icon: "g_translate",
    title: "Dịch Nhanh Việt ↔ Anh",
    desc: "Dịch hai chiều tức thì theo giọng điệu, phân tích cấu trúc & collocation theo ngữ cảnh rồi lưu thẳng vào kho thẻ nhớ.",
    tint: "bg-indigo-500/12 dark:bg-indigo-400/15",
    iconColor: "text-indigo-700 dark:text-indigo-300",
  },
  {
    tab: "library",
    icon: "library_books",
    title: "Kho Bài Học & Tự Động Nạp RSS",
    desc: "Quản lý bài học ~150 từ, tự chia đoạn từ văn bản của bạn hoặc tự động nạp bài mới mỗi ngày từ nguồn báo & podcast RSS.",
    tint: "bg-orange-500/12 dark:bg-orange-400/15",
    iconColor: "text-orange-700 dark:text-orange-300",
  },
  {
    tab: "analytics",
    icon: "bar_chart",
    title: "Thống Kê, Bản Đồ Lỗi & Drill",
    desc: "Biểu đồ Accuracy/Fluency, AI gom nhóm lỗi lặp lại, sinh bài Drill vá lỗ hổng và nhắc Dịch lại có độ trễ (3–7–21 ngày).",
    tint: "bg-violet-500/12 dark:bg-violet-400/15",
    iconColor: "text-violet-700 dark:text-violet-300",
  },
];

const METRICS = [
  { value: "150 từ/bài", label: "Độ dài tối ưu", accent: "text-light-primary dark:text-dark-primary" },
  { value: "15 phút/ngày", label: "Dễ duy trì đều đặn", accent: "text-light-primary dark:text-dark-primary" },
  { value: "14 huy hiệu", label: "Động lực mỗi mốc học", accent: "text-light-tertiary dark:text-dark-tertiary" },
  { value: "Đồng bộ Cloud", label: "Lưu trữ mọi thiết bị", accent: "text-light-primary dark:text-dark-primary" },
];

export function HomePage({
  theme,
  onToggleTheme,
  onOpenAuth,
  onEnterApp,
  isLoggedIn = false,
}: HomePageProps) {
  const prefersReducedMotion = useReducedMotion();
  const [motionPaused, setMotionPaused] = useState(false);
  const ambientActive = !prefersReducedMotion && !motionPaused;

  return (
    <div className="min-h-screen bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body antialiased overflow-x-clip">
      {/* 1. Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-50 bg-light-surface-container-lowest/85 dark:bg-dark-surface-container-low/85 backdrop-blur-md border-b border-light-outline-variant/40 dark:border-dark-outline-variant/40">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="flex items-center gap-2.5 group focus:outline-none"
          >
            <span className="w-9 h-9 rounded-lg bg-light-primary dark:bg-dark-primary-container flex items-center justify-center shadow-sm transition-transform duration-150 group-hover:scale-95">
              <span
                className="material-symbols-outlined text-dark-primary dark:text-dark-on-primary-container text-[20px]"
                aria-hidden="true"
              >
                translate
              </span>
            </span>
            <span className="font-display text-title-lg font-bold text-light-primary dark:text-dark-primary tracking-tight">
              DailyTranslate
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-7" aria-label="Điều hướng trang giới thiệu">
            <a
              href="#d2r-method"
              className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors"
            >
              Phương pháp D2R
            </a>
            <a
              href="#studios"
              className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors"
            >
              Tính năng
            </a>
            <a
              href="#rhythm"
              className="font-label text-label-lg text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-primary dark:hover:text-dark-primary transition-colors"
            >
              Hành trình
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {!prefersReducedMotion && (
              <button
                type="button"
                onClick={() => setMotionPaused((p) => !p)}
                title={motionPaused ? "Bật chuyển động nền" : "Tạm dừng chuyển động nền"}
                aria-label={motionPaused ? "Play ambient animations" : "Pause ambient animations"}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {motionPaused ? "play_circle" : "pause_circle"}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Chuyển đổi giao diện sáng tối"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                {theme === "dark" ? "light_mode" : "dark_mode"}
              </span>
            </button>
            {isLoggedIn ? (
              <button
                type="button"
                onClick={() => onEnterApp("workspace")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-sm hover:opacity-90 transition-opacity active:scale-95"
              >
                <span>Vào không gian học tập</span>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  arrow_forward
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onEnterApp("workspace")}
                  className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-lg border border-light-outline-variant/70 dark:border-dark-outline-variant/70 bg-light-surface-container-lowest dark:bg-dark-surface-container font-label text-label-lg hover:border-light-primary dark:hover:border-dark-primary transition-colors"
                >
                  Học thử miễn phí
                </button>
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-sm hover:opacity-90 transition-opacity active:scale-95"
                >
                  Đăng nhập
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* 2. Hero Section */}
        <section className="relative pt-12 pb-20 lg:pt-18 lg:pb-24">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-[420px] h-[420px] rounded-full bg-dark-primary/25 dark:bg-dark-primary/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-32 -left-24 w-[320px] h-[320px] rounded-full bg-dark-tertiary/20 dark:bg-dark-tertiary/10 blur-3xl"
          />

          <div className="relative max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left Copy */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-6 space-y-6"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm">
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    auto_awesome
                  </span>
                  AI MQM Grading
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface font-label text-label-sm">
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    psychology
                  </span>
                  Anki FSRS
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-dark-tertiary/20 dark:bg-dark-tertiary/15 text-light-tertiary dark:text-dark-tertiary font-label text-label-sm">
                  <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                    workspaces
                  </span>
                  9 Phòng &amp; Công Cụ
                </span>
              </div>

              <h1 className="font-display text-display-lg-mobile sm:text-display-lg text-light-on-surface dark:text-dark-on-surface leading-tight">
                Làm chủ tiếng Anh chủ động qua{" "}
                <span className="text-light-primary dark:text-dark-primary">
                  150 từ dịch
                </span>{" "}
                mỗi ngày
              </h1>

              <p className="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant max-w-xl leading-relaxed">
                Biến việc học thụ động thành phản xạ tự nhiên với chu trình{" "}
                <strong className="text-light-on-surface dark:text-dark-on-surface">
                  D2R (Draft → Diagnose → Revise → Reflect)
                </strong>{" "}
                cùng phản hồi chuẩn học thuật AI MQM và hệ sinh thái 9 phòng học &amp; công cụ luyện phản xạ.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                {isLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => onEnterApp("workspace")}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-lg shadow-light-primary/20 hover:opacity-90 transition-all active:scale-95"
                  >
                    <span>Vào không gian học tập</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-lg shadow-lg shadow-light-primary/20 hover:opacity-90 transition-all active:scale-95"
                    >
                      <span>Đăng nhập &amp; Bắt đầu</span>
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        arrow_forward
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEnterApp("workspace")}
                      className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/70 dark:border-dark-outline-variant/70 font-label text-label-lg text-light-on-surface dark:text-dark-on-surface hover:border-light-primary dark:hover:border-dark-primary transition-colors active:scale-95"
                    >
                      <span
                        className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary"
                        aria-hidden="true"
                      >
                        play_circle
                      </span>
                      <span>Học thử miễn phí</span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>

            {/* Right Interactive 3D Hero Visual */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.96, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.65, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-6 relative"
            >
              <Tilt3DCard maxTilt={11} depthOffset className="rounded-2xl">
                <div className="relative rounded-2xl overflow-hidden border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-2xl">
                  <img
                    src="/images/landing/hero-workspace.jpg"
                    alt="Không gian học luyện dịch Việt sang Anh 3D của DailyTranslate"
                    width={960}
                    height={720}
                    className="w-full aspect-[4/3] object-cover"
                  />
                  {/* Floating Glass Workbench Strip */}
                  <div className="p-4 sm:p-5 bg-light-surface-container-lowest/95 dark:bg-dark-surface-container-low/95 backdrop-blur-md border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
                    <div className="flex items-center justify-between gap-2 mb-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
                        <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                        <span className="ml-2 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          DailyTranslate Workbench • Bài #42
                        </span>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm">
                        Bước 3/4: Revise
                      </span>
                    </div>
                    <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface leading-snug">
                      “Remote work helps young employees{" "}
                      <span className="bg-light-primary/15 dark:bg-dark-primary/20 text-light-primary dark:text-dark-primary px-1 rounded font-semibold">
                        strike a balance
                      </span>{" "}
                      between career and life.”
                    </p>
                  </div>
                </div>
              </Tilt3DCard>

              {/* Orbiting Floating Badges */}
              <motion.div
                animate={ambientActive ? { y: [0, -8, 0], rotate: [-1, 1, -1] } : undefined}
                transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                className="hidden sm:flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-light-surface-container-lowest/92 dark:bg-dark-surface-container/92 backdrop-blur-md border border-light-outline-variant/50 dark:border-dark-outline-variant/60 shadow-xl absolute -top-5 -right-3 z-30"
              >
                <span className="material-symbols-outlined text-dark-tertiary text-[22px]" aria-hidden="true">
                  verified
                </span>
                <div>
                  <div className="font-label text-[11px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
                    AI MQM Grading
                  </div>
                  <div className="font-display text-title-lg font-bold text-light-primary dark:text-dark-primary leading-tight">
                    94/100
                  </div>
                </div>
              </motion.div>

              <motion.div
                animate={ambientActive ? { y: [0, 8, 0], rotate: [1, -1, 1] } : undefined}
                transition={{ duration: 5.2, repeat: Infinity, ease: "easeInOut" }}
                className="hidden sm:flex items-center gap-2 px-4 py-2.5 rounded-xl bg-light-surface-container-lowest/92 dark:bg-dark-surface-container/92 backdrop-blur-md border border-light-outline-variant/50 dark:border-dark-outline-variant/60 shadow-xl absolute -bottom-4 -left-3 z-30"
              >
                <span
                  className="material-symbols-outlined text-light-primary dark:text-dark-primary text-[20px]"
                  aria-hidden="true"
                >
                  bookmark_add
                </span>
                <span className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface">
                  +Collocation:{" "}
                  <span className="text-light-primary dark:text-dark-primary">
                    strike a balance
                  </span>
                </span>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* 3. Interactive D2R 4-Step Showcase */}
        <section
          id="d2r-method"
          className="py-20 bg-light-surface-container-low/70 dark:bg-dark-surface-container-low/60 border-y border-light-outline-variant/30 dark:border-dark-outline-variant/30"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5 }}
              className="text-center max-w-2xl mx-auto mb-12 space-y-3"
            >
              <span className="inline-block px-3 py-1 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm">
                CHU TRÌNH D2R ĐỘC QUYỀN
              </span>
              <h2 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                4 bước biến bản dịch nháp thành tiếng Anh tự nhiên
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Di chuột để nghiêng góc 3D, chọn từng bước bên dưới hoặc nhấn lật thẻ để xem AI MQM phân tích và nâng cấp câu văn.
              </p>
            </motion.div>

            <InteractiveD2RShowcase />
          </div>
        </section>

        {/* 4. Core Learning Studios Grid (6 tilted interactive cards) */}
        <section id="studios" className="py-20">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.5 }}
              className="text-center max-w-2xl mx-auto mb-14 space-y-3"
            >
              <span className="inline-block px-3 py-1 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm">
                HỆ SINH THÁI TOÀN DIỆN
              </span>
              <h2 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                Từ bài dịch 150 từ đến phản xạ Nghe – Nói – Đọc – Viết
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Mọi từ vựng và cấu trúc bạn vừa dịch đều được liên kết tự động qua 9 phòng học và công cụ chuyên sâu.
              </p>
            </motion.div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {STUDIOS.map((studio, idx) => (
                <motion.div
                  key={studio.tab}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.45, delay: idx * 0.05 }}
                >
                  <Tilt3DCard
                    maxTilt={8}
                    depthOffset
                    onClick={() => onEnterApp(studio.tab)}
                    ariaLabel={`Mở phòng ${studio.title}`}
                    className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 p-6 shadow-md hover:shadow-xl hover:border-light-primary/40 dark:hover:border-dark-primary/40 transition-shadow flex flex-col justify-between"
                  >
                    <div>
                      <div
                        className={`w-12 h-12 rounded-xl ${studio.tint} ${studio.iconColor} flex items-center justify-center mb-4`}
                      >
                        <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
                          {studio.icon}
                        </span>
                      </div>
                      <h3 className="font-display text-title-lg font-bold text-light-on-surface dark:text-dark-on-surface mb-2">
                        {studio.title}
                      </h3>
                      <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                        {studio.desc}
                      </p>
                    </div>
                    <div className="mt-5 inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary dark:text-dark-primary">
                      <span>Khám phá ngay</span>
                      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                        arrow_forward
                      </span>
                    </div>
                  </Tilt3DCard>
                </motion.div>
              ))}
            </div>

            {/* Bonus Gamification & Profile Highlight Strip */}
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5 }}
              className="mt-10"
            >
              <Tilt3DCard
                maxTilt={5}
                onClick={() => onEnterApp("profile")}
                ariaLabel="Mở Hồ Sơ Thành Tựu, XP và Huy Hiệu"
                className="rounded-2xl bg-dark-tertiary/15 dark:bg-dark-tertiary/10 border border-dark-tertiary/40 hover:border-dark-tertiary/80 transition-colors p-6 flex flex-col lg:flex-row items-center justify-between gap-6 shadow-sm hover:shadow-lg"
              >
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-full bg-dark-tertiary text-dark-on-tertiary flex items-center justify-center shrink-0 shadow-sm">
                    <span className="material-symbols-outlined text-[26px]" aria-hidden="true">
                      emoji_events
                    </span>
                  </div>
                  <div>
                    <h3 className="font-display text-title-lg font-bold text-light-on-surface dark:text-dark-on-surface">
                      Hồ Sơ Thành Tựu, XP, Huy Hiệu &amp; Chuỗi Ngày Học
                    </h3>
                    <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      Tích lũy kinh nghiệm mỗi ngày, mở khóa 14 huy hiệu độc quyền và giữ lửa chuỗi ngày học bền vững.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center lg:justify-end gap-5 shrink-0">
                  <div className="w-40">
                    <div className="flex justify-between font-label text-label-sm mb-1">
                      <span>Level 7</span>
                      <span className="text-light-tertiary dark:text-dark-tertiary font-bold">
                        1,450 XP
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest overflow-hidden">
                      <motion.div
                        initial={prefersReducedMotion ? false : { width: 0 }}
                        whileInView={{ width: "75%" }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8, ease: "easeOut" }}
                        className="h-full rounded-full bg-dark-tertiary"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {["T2", "T3", "T4", "T5", "T6"].map((day, idx) => (
                      <span
                        key={day}
                        className={`w-7 h-7 rounded-md font-label text-label-sm flex items-center justify-center ${
                          idx < 3
                            ? "bg-dark-tertiary text-dark-on-tertiary"
                            : idx === 3
                              ? "bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary"
                              : "bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant/50 dark:border-dark-outline-variant/50"
                        }`}
                      >
                        {day}
                      </span>
                    ))}
                  </div>
                  <span className="inline-flex items-center gap-1 font-label text-label-lg text-light-tertiary dark:text-dark-tertiary">
                    <span>Mở Hồ Sơ</span>
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </span>
                </div>
              </Tilt3DCard>
            </motion.div>
          </div>
        </section>

        {/* 5. Why D2R Works / AI Coach Visual Showcase */}
        <section
          id="rhythm"
          className="py-20 bg-light-surface-container-low/70 dark:bg-dark-surface-container-low/60 border-y border-light-outline-variant/30 dark:border-dark-outline-variant/30"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, x: -20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.55 }}
              className="lg:col-span-5"
            >
              <Tilt3DCard maxTilt={12} depthOffset className="rounded-2xl">
                <div className="relative rounded-2xl overflow-hidden border border-light-outline-variant/50 dark:border-dark-outline-variant/60 shadow-2xl">
                  <img
                    src="/images/landing/ai-speaking-studio.jpg"
                    alt="Minh họa 3D trợ lý AI luyện nói và thẻ nhớ tương tác của DailyTranslate"
                    width={800}
                    height={600}
                    loading="lazy"
                    className="w-full aspect-[4/3] object-cover"
                  />
                </div>
              </Tilt3DCard>
            </motion.div>

            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.25 }}
              transition={{ duration: 0.55 }}
              className="lg:col-span-7 space-y-6"
            >
              <span className="inline-block px-3 py-1 rounded-full bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-sm">
                NHỊP HỌC BỀN VỮNG
              </span>
              <h2 className="font-display text-headline-lg-mobile sm:text-headline-lg text-light-on-surface dark:text-dark-on-surface">
                Tại sao D2R hiệu quả hơn học vẹt truyền thống?
              </h2>
              <p className="font-body text-body-lg text-light-on-surface-variant dark:text-dark-on-surface-variant leading-relaxed">
                Thay vì đọc lướt thụ động, việc tự viết bản dịch 150 từ buộc não bộ kích hoạt vốn từ vựng chủ động, sau đó AI chỉ ra chính xác khoảng trống để bạn sửa lỗi và ghi nhớ bền vững trên PostgreSQL Cloud.
              </p>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2">
                {METRICS.map((m) => (
                  <Tilt3DCard
                    key={m.value}
                    maxTilt={10}
                    className="rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container p-4 border border-light-outline-variant/50 dark:border-dark-outline-variant/50 shadow-sm"
                  >
                    <div className={`font-display text-headline-sm font-bold ${m.accent}`}>
                      {m.value}
                    </div>
                    <div className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                      {m.label}
                    </div>
                  </Tilt3DCard>
                ))}
              </div>
            </motion.div>
          </div>
        </section>

        {/* 6. Final CTA Banner */}
        <section className="py-20">
          <div className="max-w-5xl mx-auto px-5 sm:px-8">
            <motion.div
              initial={prefersReducedMotion ? false : { opacity: 0, y: 20, scale: 0.98 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.55 }}
              className="relative overflow-hidden rounded-2xl bg-light-primary dark:bg-dark-primary-container text-light-on-primary dark:text-dark-on-primary-container p-10 md:p-14 text-center space-y-6 shadow-2xl"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-16 -right-16 w-60 h-60 rounded-full bg-dark-primary/30 blur-2xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-16 -left-16 w-52 h-52 rounded-full bg-dark-tertiary/25 blur-2xl"
              />
              <h2 className="relative font-display text-headline-lg-mobile sm:text-headline-lg">
                Sẵn sàng nâng cấp tiếng Anh chủ động ngay hôm nay?
              </h2>
              <p className="relative font-body text-body-lg opacity-90 max-w-2xl mx-auto">
                Mở khóa không gian luyện dịch D2R cá nhân hóa, 9 phòng học &amp; công cụ tương tác, tìm nhanh{" "}
                <kbd className="px-1.5 py-0.5 rounded bg-white/15 border border-white/25 font-mono text-sm">
                  ⌘K
                </kbd>
                , nhạc nền tập trung và đồng bộ Anki FSRS trên mọi thiết bị.
              </p>
              <div className="relative flex flex-wrap justify-center gap-4 pt-2">
                {isLoggedIn ? (
                  <button
                    type="button"
                    onClick={() => onEnterApp("workspace")}
                    className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-white text-light-primary font-label text-label-lg hover:bg-dark-primary/20 hover:text-white border border-transparent hover:border-white/30 transition-colors active:scale-95"
                  >
                    <span>Vào không gian học tập</span>
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={onOpenAuth}
                      className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-white text-light-primary font-label text-label-lg hover:bg-dark-primary/20 hover:text-white border border-transparent hover:border-white/30 transition-colors active:scale-95"
                    >
                      <span>Đăng nhập &amp; Bắt đầu</span>
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        arrow_forward
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onEnterApp("workspace")}
                      className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl border border-white/35 text-white font-label text-label-lg hover:bg-white/10 transition-colors active:scale-95"
                    >
                      <span>Học thử miễn phí</span>
                    </button>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        </section>
      </main>

      {/* Minimal Footer */}
      <footer className="bg-light-surface-container-low dark:bg-dark-surface-container-low border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <span
              className="material-symbols-outlined text-light-primary dark:text-dark-primary text-[20px]"
              aria-hidden="true"
            >
              translate
            </span>
            <span className="font-display text-title-lg font-bold text-light-primary dark:text-dark-primary">
              DailyTranslate
            </span>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
            © 2026 DailyTranslate. Tự học tiếng Anh qua dịch chủ động D2R.
          </p>
          <button
            type="button"
            onClick={() => onEnterApp("workspace")}
            className="font-label text-label-lg text-light-primary dark:text-dark-primary hover:underline"
          >
            Vào không gian học tập →
          </button>
        </div>
      </footer>
    </div>
  );
}
