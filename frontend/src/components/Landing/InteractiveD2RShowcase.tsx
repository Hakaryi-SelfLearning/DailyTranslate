import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Tilt3DCard } from "./Tilt3DCard";

interface D2RStep {
  key: string;
  label: string;
  icon: string;
  title: string;
  desc: string;
  shouldFlip: boolean;
  angleDeg: number;
  badge: string;
  highlightNote: string;
}

const D2R_STEPS: D2RStep[] = [
  {
    key: "draft",
    label: "1. Draft",
    icon: "edit_note",
    title: "Draft:",
    desc: "Tự dịch đoạn văn ~150 từ sang tiếng Anh trong 10 phút mà không phụ thuộc từ điển.",
    shouldFlip: false,
    angleDeg: -2,
    badge: "BƯỚC 1 • TỰ VIẾT",
    highlightNote: "Kích hoạt vốn từ chủ động của riêng bạn",
  },
  {
    key: "diagnose",
    label: "2. Diagnose",
    icon: "troubleshoot",
    title: "Diagnose:",
    desc: "AI MQM quét toàn bộ bản dịch, chỉ rõ lỗi Accuracy/Fluency và gợi ý collocation tự nhiên hơn.",
    shouldFlip: true,
    angleDeg: 1.5,
    badge: "BƯỚC 2 • AI MQM QUÉT LỖI",
    highlightNote: "Accuracy: 92 • Fluency: 96",
  },
  {
    key: "revise",
    label: "3. Revise",
    icon: "auto_fix_high",
    title: "Revise:",
    desc: "Đối chiếu bản Native Polish để tự tinh chỉnh câu văn sắc bén và chuẩn bản xứ hơn.",
    shouldFlip: true,
    angleDeg: -1,
    badge: "BƯỚC 3 • NATIVE POLISH",
    highlightNote: "“immerse myself in reading” nghe tự nhiên hơn nhiều!",
  },
  {
    key: "reflect",
    label: "4. Reflect",
    icon: "bookmarks",
    title: "Reflect:",
    desc: "Lưu ngay cụm từ đắt giá vào thẻ nhớ Anki FSRS & ghi chú rút kinh nghiệm để nhớ lâu dài.",
    shouldFlip: true,
    angleDeg: 2,
    badge: "BƯỚC 4 • LƯU & PHẢN TƯ",
    highlightNote: "Tự động đồng bộ vào Kho Thẻ Nhớ & Supabase",
  },
];

export function InteractiveD2RShowcase() {
  const prefersReducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  const step = D2R_STEPS[activeIndex];

  const handleSelectStep = (idx: number) => {
    setActiveIndex(idx);
    setIsFlipped(D2R_STEPS[idx].shouldFlip);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
      {/* Left: 3D Illustration Preview responding to step angle */}
      <div className="lg:col-span-5">
        <Tilt3DCard maxTilt={10} depthOffset className="rounded-xl">
          <motion.div
            animate={
              prefersReducedMotion
                ? undefined
                : { rotateZ: step.angleDeg * 1.2, y: activeIndex % 2 === 0 ? 0 : -6 }
            }
            transition={{ type: "spring", stiffness: 180, damping: 20 }}
            className="relative overflow-hidden rounded-xl border border-light-outline-variant/60 dark:border-dark-outline-variant/60 bg-light-surface-container-lowest dark:bg-dark-surface-container-low shadow-xl"
          >
            <img
              src="/images/landing/d2r-workbench.jpg"
              alt="Minh họa 3D chu trình học dịch 4 bước Draft, Diagnose, Revise, Reflect"
              width={800}
              height={600}
              loading="lazy"
              className="w-full aspect-[4/3] object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/75 via-black/35 to-transparent flex items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-light-primary text-dark-primary">
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    {step.icon}
                  </span>
                </span>
                <div>
                  <div className="text-[11px] font-semibold tracking-wider text-dark-primary uppercase">
                    {step.badge}
                  </div>
                  <div className="text-xs text-white/90">{step.highlightNote}</div>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-white/15 backdrop-blur-sm px-2.5 py-1 text-[11px] font-semibold">
                {activeIndex + 1}/4
              </span>
            </div>
          </motion.div>
        </Tilt3DCard>
      </div>

      {/* Right: Interactive Stepper + 3D Flip Card */}
      <div className="lg:col-span-7 flex flex-col gap-5">
        {/* Step Selector Pills */}
        <div
          className="flex flex-wrap gap-2.5"
          role="tablist"
          aria-label="Các bước chu trình D2R"
        >
          {D2R_STEPS.map((item, idx) => {
            const active = idx === activeIndex;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSelectStep(idx)}
                className={`relative px-4 py-2.5 rounded-full font-label text-label-lg transition-colors duration-200 ${
                  active
                    ? "text-light-on-primary dark:text-dark-on-primary shadow-sm"
                    : "bg-light-surface-container-lowest dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant border border-light-outline-variant/60 dark:border-dark-outline-variant/60 hover:border-light-primary dark:hover:border-dark-primary"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="d2r-active-pill"
                    transition={{ type: "spring", stiffness: 360, damping: 28 }}
                    className="absolute inset-0 rounded-full bg-light-primary dark:bg-dark-primary -z-0"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Step Description & Flip Control */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-5 py-3.5 rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/50 dark:border-dark-outline-variant/50 shadow-sm">
          <div className="flex items-start sm:items-center gap-3">
            <span
              className="material-symbols-outlined text-light-primary dark:text-dark-primary text-[24px] shrink-0"
              aria-hidden="true"
            >
              {step.icon}
            </span>
            <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface">
              <strong>{step.title}</strong> {step.desc}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsFlipped((prev) => !prev)}
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary font-label text-label-lg hover:bg-light-primary/20 dark:hover:bg-dark-primary/25 transition-colors duration-200 active:scale-95"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              flip
            </span>
            <span>{isFlipped ? "Xem mặt trước" : "Lật thẻ 3D"}</span>
          </button>
        </div>

        {/* 3D Flip Card */}
        <div style={{ perspective: "1300px" }} className="w-full">
          <motion.div
            animate={prefersReducedMotion ? undefined : { rotateY: isFlipped ? 180 : 0 }}
            transition={{ type: "spring", stiffness: 120, damping: 18, mass: 0.9 }}
            style={{ transformStyle: "preserve-3d" }}
            className="relative min-h-[260px] w-full cursor-pointer"
            onClick={() => setIsFlipped((prev) => !prev)}
            role="button"
            tabIndex={0}
            aria-label="Lật thẻ so sánh bản dịch nháp và phản hồi AI MQM"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setIsFlipped((prev) => !prev);
              }
            }}
          >
            {/* Front Face */}
            <div
              style={{
                backfaceVisibility: "hidden",
                WebkitBackfaceVisibility: "hidden",
              }}
              className={`rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border border-light-outline-variant/60 dark:border-dark-outline-variant/60 p-6 sm:p-7 shadow-lg ${
                prefersReducedMotion && isFlipped ? "hidden" : ""
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <span className="px-3 py-1 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface font-label text-label-sm">
                  MẶT TRƯỚC • ĐỀ BÀI &amp; BẢN NHÁP
                </span>
                <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Chủ đề: Thói quen số
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-light-surface-container-low dark:bg-dark-surface-container-lowest border border-light-outline-variant/30 dark:border-dark-outline-variant/30">
                  <div className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant mb-2">
                    TIẾNG VIỆT
                  </div>
                  <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                    “Việc tắt thông báo điện thoại vào buổi tối giúp tôi tập trung đọc sách và ngủ sâu hơn.”
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-light-surface-container-lowest dark:bg-dark-surface-container-high/50 border border-light-primary/35 dark:border-dark-primary/35">
                  <div className="font-label text-label-sm text-light-primary dark:text-dark-primary mb-2">
                    BẢN DỊCH NHÁP (DRAFT)
                  </div>
                  <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                    “Turning off phone notifications in the evening helps me focus on reading books and sleep more deeply.”
                  </p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-end gap-1.5 font-label text-label-sm text-light-primary dark:text-dark-primary">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  touch_app
                </span>
                <span>Nhấn vào thẻ để lật 3D xem AI MQM phân tích</span>
              </div>
            </div>

            {/* Back Face */}
            <div
              style={
                prefersReducedMotion
                  ? undefined
                  : {
                      backfaceVisibility: "hidden",
                      WebkitBackfaceVisibility: "hidden",
                      transform: "rotateY(180deg)",
                    }
              }
              className={`rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container border-2 border-light-primary/45 dark:border-dark-primary/45 p-6 sm:p-7 shadow-lg ${
                prefersReducedMotion
                  ? isFlipped
                    ? "block"
                    : "hidden"
                  : "absolute inset-0"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <span className="px-3 py-1 rounded-full bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-label-sm">
                  MẶT SAU • AI MQM &amp; NATIVE POLISH
                </span>
                <span className="font-label text-label-lg text-light-tertiary dark:text-dark-tertiary font-bold">
                  MQM Score: 95/100
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-lg bg-light-primary/10 dark:bg-dark-primary/10 border border-light-primary/25 dark:border-dark-primary/25">
                  <div className="font-label text-label-sm text-light-primary dark:text-dark-primary mb-2">
                    NATIVE POLISH
                  </div>
                  <p className="font-body text-body-md text-light-on-surface dark:text-dark-on-surface leading-relaxed">
                    “Muting phone notifications at night helps me{" "}
                    <span className="underline decoration-light-primary dark:decoration-dark-primary decoration-2 font-semibold">
                      immerse myself in
                    </span>{" "}
                    reading and{" "}
                    <span className="underline decoration-light-primary dark:decoration-dark-primary decoration-2 font-semibold">
                      get a deeper sleep
                    </span>
                    .”
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-dark-tertiary/15 dark:bg-dark-tertiary/10 border border-dark-tertiary/40">
                  <div className="font-label text-label-sm text-light-tertiary dark:text-dark-tertiary mb-2">
                    THẺ NHỚ COLLOCATION ĐÃ LƯU
                  </div>
                  <div className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                    immerse oneself in
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                    Đắm mình vào, tập trung trọn vẹn vào điều gì đó.
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
