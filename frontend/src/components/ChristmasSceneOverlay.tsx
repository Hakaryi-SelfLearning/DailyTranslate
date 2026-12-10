import { useEffect, useState } from "react";
import Snowfall from "react-snowfall";
import type { Theme } from "../hooks/useTheme";

interface ChristmasSceneOverlayProps {
  theme?: Theme;
}

const STARS = [
  { left: "8%", top: "11%", size: 10, delay: "0s" },
  { left: "16%", top: "18%", size: 7, delay: "0.9s" },
  { left: "26%", top: "9%", size: 9, delay: "1.7s" },
  { left: "39%", top: "14%", size: 6, delay: "0.4s" },
  { left: "54%", top: "8%", size: 8, delay: "1.3s" },
  { left: "66%", top: "16%", size: 10, delay: "2.1s" },
  { left: "74%", top: "10%", size: 7, delay: "0.7s" },
  { left: "82%", top: "22%", size: 8, delay: "1.5s" },
  { left: "93%", top: "24%", size: 9, delay: "2.4s" },
  { left: "47%", top: "21%", size: 6, delay: "1.1s" },
];

export function ChristmasSceneOverlay({ theme = "light" }: ChristmasSceneOverlayProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const isDark = theme === "dark";

  return (
    <div
      className={`xmas-scene ${isDark ? "xmas-scene--dark" : "xmas-scene--light"}`}
      aria-hidden="true"
    >
      {/* Tuyết rơi (react-snowfall) */}
      {!prefersReducedMotion && (
        <Snowfall
          color={isDark ? "#ffffff" : "#e0f2fe"}
          snowflakeCount={75}
          radius={[1.2, 3.8]}
          speed={[0.6, 1.8]}
          wind={[-0.4, 0.8]}
          style={{
            position: "fixed",
            inset: 0,
            width: "100vw",
            height: "100vh",
            pointerEvents: "none",
            zIndex: 1,
          }}
        />
      )}

      {/* Bầu trời sao lấp lánh */}
      <div className="xmas-stars">
        {STARS.map((star, idx) => (
          <svg
            key={idx}
            className="xmas-star"
            style={{
              left: star.left,
              top: star.top,
              width: star.size,
              height: star.size,
              animationDelay: star.delay,
            }}
            viewBox="0 0 24 24"
            fill="currentColor"
          >
            <path d="M12 1L14.6 9.4L23 12L14.6 14.6L12 23L9.4 14.6L1 12L9.4 9.4Z" />
          </svg>
        ))}
      </div>

      {/* Ánh trăng sáng */}
      <div className="xmas-moon-wrap">
        <div className="xmas-moon-halo" />
        <svg className="xmas-moon" viewBox="0 0 120 120" fill="none">
          <defs>
            <radialGradient id="xmasMoonGrad" cx="38%" cy="35%" r="65%">
              <stop offset="0%" stopColor="#fffef2" />
              <stop offset="55%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#f59e0b" />
            </radialGradient>
          </defs>
          <circle cx="60" cy="60" r="44" fill="url(#xmasMoonGrad)" />
          <circle cx="44" cy="46" r="7" fill="#fde047" opacity="0.45" />
          <circle cx="72" cy="68" r="9" fill="#f59e0b" opacity="0.28" />
          <circle cx="66" cy="40" r="4.5" fill="#fde047" opacity="0.4" />
          <circle cx="48" cy="74" r="5" fill="#f59e0b" opacity="0.25" />
        </svg>
      </div>

      {/* Ông già Noel & Cỗ xe tuần lộc bay ngang bầu trời */}
      <div className="xmas-santa-track">
        <svg className="xmas-santa-sleigh" viewBox="0 0 360 110" fill="none">
          {/* Dây cương vàng */}
          <path
            d="M118 62 Q170 52 214 58 M118 66 Q210 60 264 56 M118 68 Q250 64 316 54"
            stroke="#fbbf24"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.9"
          />

          {/* Bụi phép thuật lấp lánh sau xe */}
          <circle cx="16" cy="78" r="2.6" fill="#fde047" opacity="0.85" />
          <circle cx="30" cy="84" r="1.8" fill="#fef08a" opacity="0.7" />
          <circle cx="8" cy="86" r="1.6" fill="#fbbf24" opacity="0.6" />

          {/* Cỗ xe trượt tuyết */}
          <path
            d="M34 86 Q28 96 42 96 L124 96 Q138 96 142 84"
            stroke="#f59e0b"
            strokeWidth="4"
            strokeLinecap="round"
          />
          <path d="M52 82 L52 95 M112 82 L112 95" stroke="#f59e0b" strokeWidth="3.2" />
          <path
            d="M38 56 Q44 82 64 84 L118 84 Q130 84 134 66 Q126 60 116 64 L66 64 Q54 50 38 56 Z"
            fill="#dc2626"
            stroke="#fbbf24"
            strokeWidth="2.2"
          />

          {/* Túi quà trên xe */}
          <ellipse cx="64" cy="54" rx="14" ry="12" fill="#92400e" />
          <rect x="52" y="42" width="10" height="10" rx="2" fill="#16a34a" />
          <rect x="64" y="40" width="9" height="9" rx="2" fill="#2563eb" />

          {/* Ông già Noel */}
          <circle cx="94" cy="48" r="11" fill="#dc2626" />
          <circle cx="94" cy="34" r="8" fill="#fed7aa" />
          {/* Râu trắng */}
          <path d="M87 36 Q94 49 101 36 Q98 44 94 45 Q90 44 87 36 Z" fill="#ffffff" />
          {/* Mũ Noel */}
          <path d="M86 30 Q94 17 104 28 Z" fill="#dc2626" />
          <rect x="85" y="28" width="18" height="4" rx="2" fill="#ffffff" />
          <circle cx="105" cy="27" r="3" fill="#ffffff" />
          {/* Tay vẫy */}
          <path d="M102 46 L116 40" stroke="#dc2626" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="117" cy="39" r="3" fill="#ffffff" />

          {/* 3 chú tuần lộc */}
          {[
            { x: 205, y: 58, rudolph: false },
            { x: 256, y: 54, rudolph: false },
            { x: 308, y: 50, rudolph: true },
          ].map((deer, idx) => (
            <g key={idx} transform={`translate(${deer.x}, ${deer.y})`}>
              {/* Chân chạy */}
              <path
                d="M6 16 L0 29 M14 16 L18 28 M24 15 L20 27 M28 15 L36 25"
                stroke="#78350f"
                strokeWidth="2.8"
                strokeLinecap="round"
              />
              {/* Thân tuần lộc */}
              <ellipse cx="18" cy="11" rx="14" ry="7.5" fill="#92400e" />
              {/* Cổ & đầu */}
              <path d="M27 8 L34 -2 L42 0 L40 6 L31 12 Z" fill="#92400e" />
              {/* Khăn đỏ cổ */}
              <path d="M26 7 Q31 11 33 6" stroke="#ef4444" strokeWidth="3" strokeLinecap="round" />
              {/* Sừng tuần lộc */}
              <path
                d="M34 -2 L32 -12 M32 -7 L27 -10 M36 -2 L39 -12 M39 -7 L43 -10"
                stroke="#d97706"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              {/* Mũi đỏ Rudolph */}
              {deer.rudolph ? (
                <>
                  <circle cx="43" cy="2" r="4.5" fill="#ef4444" opacity="0.45" />
                  <circle cx="43" cy="2" r="2.6" fill="#ef4444" />
                </>
              ) : (
                <circle cx="42.5" cy="2" r="1.8" fill="#451a03" />
              )}
            </g>
          ))}
        </svg>
      </div>

      {/* Góc dưới trái: Ngôi nhà tuyết + Cây thông nhỏ */}
      <div className="xmas-left-village">
        {/* Khói ống khói */}
        <div className="xmas-smoke xmas-smoke--1" />
        <div className="xmas-smoke xmas-smoke--2" />
        <div className="xmas-smoke xmas-smoke--3" />

        <svg className="xmas-cabin-svg" viewBox="0 0 240 175" fill="none">
          {/* Đồi tuyết nền */}
          <path d="M0 165 Q65 138 140 154 Q195 140 240 162 L240 175 L0 175 Z" fill="#f8fafc" />
          <path
            d="M0 165 Q65 138 140 154 Q195 140 240 162"
            stroke="#cbd5e1"
            strokeWidth="1.5"
            opacity="0.7"
          />

          {/* Cây thông nhỏ bên cạnh nhà */}
          <g transform="translate(172, 48)">
            <rect x="24" y="92" width="10" height="18" rx="2" fill="#78350f" />
            <polygon points="29,10 6,50 52,50" fill="#15803d" />
            <polygon points="29,30 2,74 56,74" fill="#166534" />
            <polygon points="29,52 -2,96 60,96" fill="#14532d" />
            {/* Tuyết phủ tán cây */}
            <path d="M29 10 L17 30 Q29 34 41 30 Z" fill="#f8fafc" opacity="0.92" />
            {/* Sao đỉnh cây */}
            <polygon
              points="29,2 31,8 37,8 32,12 34,18 29,14 24,18 26,12 21,8 27,8"
              fill="#fbbf24"
            />
            {/* Đèn trang trí */}
            <circle cx="22" cy="44" r="2.5" fill="#ef4444" className="xmas-bulb xmas-bulb--1" />
            <circle cx="36" cy="48" r="2.5" fill="#fde047" className="xmas-bulb xmas-bulb--2" />
            <circle cx="18" cy="68" r="2.5" fill="#38bdf8" className="xmas-bulb xmas-bulb--3" />
            <circle cx="40" cy="66" r="2.5" fill="#ef4444" className="xmas-bulb xmas-bulb--1" />
            <circle cx="29" cy="84" r="2.5" fill="#fde047" className="xmas-bulb xmas-bulb--2" />
          </g>

          {/* Ống khói */}
          <rect x="122" y="34" width="20" height="36" rx="2" fill="#9a3412" />
          <path d="M119 34 Q132 28 145 34 L145 40 Q132 43 119 40 Z" fill="#f8fafc" />

          {/* Thân ngôi nhà gỗ */}
          <rect x="34" y="78" width="114" height="78" rx="4" fill="#7c2d12" />
          <path d="M34 96 H148 M34 114 H148 M34 132 H148" stroke="#451a03" strokeWidth="1.5" opacity="0.5" />

          {/* Cửa chính + vòng nguyệt quế */}
          <rect x="76" y="106" width="28" height="50" rx="14" fill="#451a03" />
          <circle cx="90" cy="126" r="7" stroke="#16a34a" strokeWidth="3.5" />
          <circle cx="90" cy="120" r="2" fill="#ef4444" />

          {/* Cửa sổ phát sáng vàng ấm */}
          <rect x="44" y="96" width="22" height="24" rx="3" fill="#fef08a" />
          <path d="M55 96 V120 M44 108 H66" stroke="#7c2d12" strokeWidth="2.2" />
          <rect x="114" y="96" width="22" height="24" rx="3" fill="#fef08a" />
          <path d="M125 96 V120 M114 108 H136" stroke="#7c2d12" strokeWidth="2.2" />

          {/* Mái nhà phủ tuyết dày */}
          <path d="M20 82 L91 32 L162 82 Z" fill="#991b1b" />
          <path
            d="M16 82 L91 27 L166 82 Q154 90 144 82 Q132 90 120 82 Q105 90 91 82 Q77 90 62 82 Q48 90 36 82 Q24 90 16 82 Z"
            fill="#f8fafc"
          />
          {/* Bệ tuyết cửa sổ */}
          <rect x="42" y="119" width="26" height="5" rx="2.5" fill="#f8fafc" />
          <rect x="112" y="119" width="26" height="5" rx="2.5" fill="#f8fafc" />
        </svg>
      </div>

      {/* Góc dưới phải (phía trên trình phát nhạc): Cây thông Noel lớn + Người tuyết */}
      <div className="xmas-right-corner">
        <svg className="xmas-tree-snowman-svg" viewBox="0 0 220 190" fill="none">
          {/* Đồi tuyết nền */}
          <path d="M0 176 Q65 152 135 166 Q182 152 220 172 L220 190 L0 190 Z" fill="#f8fafc" />

          {/* Cây thông Noel lớn */}
          <g transform="translate(88, 12)">
            <rect x="52" y="138" width="16" height="24" rx="3" fill="#78350f" />
            {/* Hộp quà dưới gốc cây */}
            <rect x="28" y="144" width="22" height="18" rx="2" fill="#dc2626" />
            <path d="M39 144 V162 M28 153 H50" stroke="#fbbf24" strokeWidth="2.5" />
            <rect x="70" y="146" width="20" height="16" rx="2" fill="#2563eb" />
            <path d="M80 146 V162 M70 154 H90" stroke="#fde047" strokeWidth="2.2" />

            {/* Tán lá cây thông */}
            <polygon points="60,18 28,64 92,64" fill="#15803d" />
            <polygon points="60,44 18,98 102,98" fill="#166534" />
            <polygon points="60,72 8,140 112,140" fill="#14532d" />

            {/* Dây kim tuyến */}
            <path
              d="M42 54 Q60 64 78 54 M30 86 Q60 100 90 86 M20 122 Q60 138 100 122"
              stroke="#fbbf24"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.85"
            />

            {/* Ngôi sao đỉnh cây */}
            <polygon
              points="60,2 63.5,11 73,11 65.5,17 68,26 60,20.5 52,26 54.5,17 47,11 56.5,11"
              fill="#fbbf24"
            />

            {/* Đèn & quả châu */}
            <circle cx="54" cy="46" r="3.4" fill="#ef4444" className="xmas-bulb xmas-bulb--1" />
            <circle cx="69" cy="52" r="3.4" fill="#fde047" className="xmas-bulb xmas-bulb--2" />
            <circle cx="42" cy="78" r="3.6" fill="#38bdf8" className="xmas-bulb xmas-bulb--3" />
            <circle cx="62" cy="84" r="3.6" fill="#ef4444" className="xmas-bulb xmas-bulb--1" />
            <circle cx="80" cy="79" r="3.6" fill="#fde047" className="xmas-bulb xmas-bulb--2" />
            <circle cx="34" cy="116" r="4" fill="#fbbf24" className="xmas-bulb xmas-bulb--2" />
            <circle cx="56" cy="122" r="4" fill="#38bdf8" className="xmas-bulb xmas-bulb--3" />
            <circle cx="76" cy="118" r="4" fill="#ef4444" className="xmas-bulb xmas-bulb--1" />
            <circle cx="92" cy="128" r="3.6" fill="#fde047" className="xmas-bulb xmas-bulb--2" />
          </g>

          {/* Người tuyết dễ thương */}
          <g className="xmas-snowman-bob" transform="translate(18, 76)">
            {/* Tay cành cây */}
            <path
              d="M18 46 L2 32 M2 32 L-2 26 M2 32 L-4 35"
              stroke="#78350f"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <path
              d="M54 46 L70 30 M70 30 L74 24 M70 30 L76 33"
              stroke="#78350f"
              strokeWidth="2.8"
              strokeLinecap="round"
            />

            {/* Thân dưới & thân giữa */}
            <circle cx="36" cy="74" r="24" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
            <circle cx="36" cy="44" r="18" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
            {/* Cúc áo than */}
            <circle cx="36" cy="42" r="2.2" fill="#1e293b" />
            <circle cx="36" cy="52" r="2.2" fill="#1e293b" />
            <circle cx="36" cy="68" r="2.4" fill="#1e293b" />

            {/* Đầu */}
            <circle cx="36" cy="20" r="13.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
            {/* Mắt & má hồng */}
            <circle cx="31" cy="17" r="1.8" fill="#0f172a" />
            <circle cx="41" cy="17" r="1.8" fill="#0f172a" />
            <circle cx="27" cy="21" r="2.4" fill="#fda4af" opacity="0.8" />
            <circle cx="45" cy="21" r="2.4" fill="#fda4af" opacity="0.8" />
            {/* Mũi cà rốt */}
            <polygon points="36,19 48,22 36,24" fill="#f97316" />
            {/* Miệng cười */}
            <path d="M31 25 Q36 29 41 25" stroke="#0f172a" strokeWidth="1.4" strokeLinecap="round" />

            {/* Khăn choàng cổ đỏ */}
            <rect x="23" y="30" width="26" height="6" rx="3" fill="#dc2626" />
            <path d="M40 34 L46 49 L39 50 L35 35 Z" fill="#dc2626" />

            {/* Mũ chóp đen */}
            <rect x="21" y="6" width="30" height="4" rx="2" fill="#1e293b" />
            <rect x="26" y="-8" width="20" height="15" rx="2" fill="#1e293b" />
            <rect x="26" y="2" width="20" height="3.5" fill="#dc2626" />
          </g>
        </svg>
      </div>
    </div>
  );
}
