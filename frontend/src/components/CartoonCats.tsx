import type { CSSProperties } from "react";

export function PawBadgeIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <ellipse cx="16" cy="20.5" rx="7.2" ry="6" fill="currentColor" />
      <circle cx="8" cy="12" r="2.7" fill="currentColor" />
      <circle cx="13.2" cy="8.5" r="2.7" fill="currentColor" />
      <circle cx="18.8" cy="8.5" r="2.7" fill="currentColor" />
      <circle cx="24" cy="12" r="2.7" fill="currentColor" />
    </svg>
  );
}

interface StudyCatMascotProps {
  mood: "idle" | "diagnose" | "celebrate";
  message?: string;
}

export function StudyCatMascot({ mood, message }: StudyCatMascotProps) {
  const defaultMsg =
    mood === "celebrate"
      ? "Meow! Tuyệt vời, bạn đã hoàn thành bài dịch hôm nay rồi!"
      : mood === "diagnose"
      ? "Mình đã khoanh vùng lỗi MQM rồi, bạn tự sửa lại nhé!"
      : "Cố lên! Mỗi ngày 150 từ thôi là tiến bộ rõ rệt luôn đó!";

  return (
    <div className="cat-mascot-banner" role="status" aria-live="polite">
      <div className="cat-svg-wrap" aria-hidden="true">
        <svg className="cat-bob" width="84" height="78" viewBox="0 0 120 110" fill="none">
          {/* Tail */}
          <path
            className="cat-tail"
            d="M88 86 C108 86, 114 62, 102 52 C96 47, 90 54, 95 60 C100 66, 98 76, 86 78"
            stroke="#EA580C"
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
          />
          {/* Body */}
          <ellipse cx="60" cy="82" rx="30" ry="22" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" />
          <ellipse cx="60" cy="85" rx="16" ry="15" fill="#FFF7ED" />
          {/* Ears */}
          <path d="M30 40 L26 12 L48 28 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M90 40 L94 12 L72 28 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M32 34 L30 19 L43 29 Z" fill="#FDE68A" />
          <path d="M88 34 L90 19 L77 29 Z" fill="#FDE68A" />
          {/* Head */}
          <ellipse cx="60" cy="48" rx="31" ry="25" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" />
          {/* Tabby Forehead Stripes */}
          <path d="M60 24 L60 32 M52 26 L54 33 M68 26 L66 33" stroke="#9A3412" strokeWidth="2.5" strokeLinecap="round" />
          {/* Cheeks */}
          <ellipse cx="38" cy="53" rx="5.5" ry="3.2" fill="#FDBA74" opacity="0.85" />
          <ellipse cx="82" cy="53" rx="5.5" ry="3.2" fill="#FDBA74" opacity="0.85" />
          {/* Eyes */}
          {mood === "celebrate" ? (
            <g stroke="#27272A" strokeWidth="2.8" strokeLinecap="round" fill="none">
              <path d="M43 46 Q48 40 53 46" />
              <path d="M67 46 Q72 40 77 46" />
            </g>
          ) : (
            <g className="cat-eyes">
              <circle cx="48" cy="45" r="4.2" fill="#27272A" />
              <circle cx="72" cy="45" r="4.2" fill="#27272A" />
              <circle cx="46.5" cy="43.5" r="1.4" fill="#FFFFFF" />
              <circle cx="70.5" cy="43.5" r="1.4" fill="#FFFFFF" />
            </g>
          )}
          {/* Nose & Mouth */}
          <polygon points="57,51 63,51 60,55" fill="#BE123C" />
          <path d="M53 57 Q56.5 61 60 56 Q63.5 61 67 57" stroke="#27272A" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          {/* Whiskers */}
          <g stroke="#9A3412" strokeWidth="1.6" strokeLinecap="round">
            <line x1="22" y1="47" x2="34" y2="49" />
            <line x1="21" y1="54" x2="34" y2="54" />
            <line x1="98" y1="47" x2="86" y2="49" />
            <line x1="99" y1="54" x2="86" y2="54" />
          </g>
          {/* Paws */}
          <ellipse cx="45" cy="96" rx="8" ry="5.5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.2" />
          <ellipse cx="75" cy="96" rx="8" ry="5.5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.2" />
          {/* Sparkle star when celebrating */}
          {mood === "celebrate" && (
            <path d="M16 18 L18.5 23 L24 25 L18.5 27 L16 32 L13.5 27 L8 25 L13.5 23 Z" fill="var(--color-yellow)" stroke="var(--color-amber)" strokeWidth="1.2" />
          )}
        </svg>
      </div>
      <div className="cat-speech-bubble">
        <span style={{ fontWeight: 700, color: "var(--color-primary-hover)", fontSize: "0.82rem", display: "block", marginBottom: 2 }}>
          Mèo Cam Đồng Hành
        </span>
        <span>{message || defaultMsg}</span>
      </div>
    </div>
  );
}

export function PeekingCat({ style }: { style?: CSSProperties }) {
  return (
    <div style={{ display: "flex", justifyContent: "center", pointerEvents: "none", ...style }} aria-hidden="true">
      <svg className="cat-bob" width="110" height="62" viewBox="0 0 120 68" fill="none">
        <g className="cat-ear-left">
          <path d="M28 42 L22 10 L48 28 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M30 35 L27 18 L43 29 Z" fill="#FDE68A" />
        </g>
        <g className="cat-ear-right">
          <path d="M92 42 L98 10 L72 28 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M90 35 L93 18 L77 29 Z" fill="#FDE68A" />
        </g>
        <path d="M24 62 C24 30, 96 30, 96 62 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" />
        <path d="M60 33 L60 41 M52 35 L54 41 M68 35 L66 41" stroke="#9A3412" strokeWidth="2.4" strokeLinecap="round" />
        <g className="cat-eyes">
          <circle cx="46" cy="49" r="4" fill="#27272A" />
          <circle cx="74" cy="49" r="4" fill="#27272A" />
          <circle cx="44.8" cy="47.5" r="1.3" fill="#FFFFFF" />
          <circle cx="72.8" cy="47.5" r="1.3" fill="#FFFFFF" />
        </g>
        <polygon points="57,54 63,54 60,57" fill="#BE123C" />
        {/* Little paws resting on edge */}
        <ellipse cx="38" cy="61" rx="9" ry="5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.2" />
        <ellipse cx="82" cy="61" rx="9" ry="5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.2" />
      </svg>
    </div>
  );
}

export function SleepingCat() {
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }} aria-hidden="true">
      <svg className="cat-bob" width="96" height="62" viewBox="0 0 120 76" fill="none">
        {/* Curled body */}
        <ellipse cx="62" cy="50" rx="38" ry="20" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" />
        {/* Tail curled around */}
        <path d="M28 54 C14 54, 12 36, 26 34 C34 33, 38 40, 32 45" stroke="#EA580C" strokeWidth="9" strokeLinecap="round" fill="none" />
        {/* Head resting */}
        <ellipse cx="76" cy="44" rx="21" ry="17" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" />
        <path d="M62 32 L58 18 L70 28 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M88 32 L94 18 L82 28 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.2" strokeLinejoin="round" />
        {/* Closed peaceful eyes */}
        <path d="M66 45 Q70 49 74 45" stroke="#27272A" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <path d="M80 45 Q84 49 88 45" stroke="#27272A" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        <polygon points="75,49 79,49 77,52" fill="#BE123C" />
        {/* Floating Zzz */}
        <text className="cat-zzz" x="96" y="22" fill="var(--color-primary)" fontSize="13" fontWeight="800">Z</text>
        <text className="cat-zzz cat-zzz-delay" x="106" y="13" fill="var(--color-amber)" fontSize="10" fontWeight="800">z</text>
      </svg>
    </div>
  );
}

export function NavbarCat() {
  return (
    <svg className="cat-bob" width="34" height="32" viewBox="0 0 64 60" fill="none" aria-hidden="true">
      <path d="M14 26 L10 6 L26 18 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M50 26 L54 6 L38 18 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" strokeLinejoin="round" />
      <ellipse cx="32" cy="34" rx="20" ry="17" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" />
      <path d="M32 18 L32 23 M26 19 L27 24 M38 19 L37 24" stroke="#9A3412" strokeWidth="2" strokeLinecap="round" />
      <g className="cat-eyes">
        <circle cx="24" cy="33" r="2.8" fill="#27272A" />
        <circle cx="40" cy="33" r="2.8" fill="#27272A" />
        <circle cx="23.2" cy="32" r="0.9" fill="#FFFFFF" />
        <circle cx="39.2" cy="32" r="0.9" fill="#FFFFFF" />
      </g>
      <polygon points="30,37 34,37 32,39.5" fill="#BE123C" />
      <path d="M27 41 Q30 44 32 40.5 Q34 44 37 41" stroke="#27272A" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function ReadingCat() {
  return (
    <svg className="cat-bob" width="52" height="46" viewBox="0 0 90 80" fill="none" aria-hidden="true">
      <path d="M22 30 L18 10 L35 22 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" strokeLinejoin="round" />
      <path d="M68 30 L72 10 L55 22 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" strokeLinejoin="round" />
      <ellipse cx="45" cy="38" rx="24" ry="19" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" />
      {/* Round glasses */}
      <circle cx="35" cy="37" r="7" fill="var(--color-surface-amber)" fillOpacity="0.45" stroke="#27272A" strokeWidth="2" />
      <circle cx="55" cy="37" r="7" fill="var(--color-surface-amber)" fillOpacity="0.45" stroke="#27272A" strokeWidth="2" />
      <line x1="42" y1="37" x2="48" y2="37" stroke="#27272A" strokeWidth="2" />
      <circle cx="35" cy="37" r="2.5" fill="#27272A" />
      <circle cx="55" cy="37" r="2.5" fill="#27272A" />
      <polygon points="43,43 47,43 45,46" fill="#BE123C" />
      {/* Tiny open book */}
      <path d="M22 58 L45 63 L68 58 L68 74 L45 78 L22 74 Z" fill="var(--color-yellow-soft)" stroke="var(--color-amber)" strokeWidth="2" strokeLinejoin="round" />
      <line x1="45" y1="63" x2="45" y2="78" stroke="var(--color-amber)" strokeWidth="2" />
    </svg>
  );
}

export function LibraryCat() {
  return (
    <svg className="cat-bob" width="66" height="56" viewBox="0 0 100 84" fill="none" aria-hidden="true">
      <path className="cat-tail" d="M76 66 C92 66, 95 46, 84 40" stroke="#EA580C" strokeWidth="8" strokeLinecap="round" fill="none" />
      <ellipse cx="50" cy="60" rx="28" ry="18" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" />
      <path d="M26 32 L22 10 L40 22 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M74 32 L78 10 L60 22 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" strokeLinejoin="round" />
      <ellipse cx="50" cy="36" rx="24" ry="18" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" />
      <path d="M50 19 L50 25 M43 21 L45 26 M57 21 L55 26" stroke="#9A3412" strokeWidth="2" strokeLinecap="round" />
      <g className="cat-eyes">
        <circle cx="40" cy="35" r="3.4" fill="#27272A" />
        <circle cx="60" cy="35" r="3.4" fill="#27272A" />
        <circle cx="39" cy="34" r="1.1" fill="#FFFFFF" />
        <circle cx="59" cy="34" r="1.1" fill="#FFFFFF" />
      </g>
      <polygon points="48,40 52,40 50,43" fill="#BE123C" />
      {/* Stack of 2 colorful books */}
      <rect x="28" y="68" width="44" height="7" rx="3" fill="var(--color-yellow)" stroke="var(--color-amber)" strokeWidth="1.8" />
      <rect x="32" y="61" width="36" height="7" rx="3" fill="var(--color-surface)" stroke="var(--color-primary)" strokeWidth="1.8" />
    </svg>
  );
}

export function CheeringCat() {
  return (
    <svg className="cat-bob" width="66" height="58" viewBox="0 0 100 88" fill="none" aria-hidden="true">
      {/* Raised cheering paws */}
      <ellipse cx="22" cy="48" rx="7" ry="11" transform="rotate(-25 22 48)" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" />
      <ellipse cx="78" cy="48" rx="7" ry="11" transform="rotate(25 78 48)" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" />
      <ellipse cx="50" cy="64" rx="24" ry="18" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" />
      <ellipse cx="50" cy="67" rx="13" ry="12" fill="#FFF7ED" />
      <path d="M27 34 L23 12 L41 24 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M73 34 L77 12 L59 24 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" strokeLinejoin="round" />
      <ellipse cx="50" cy="38" rx="24" ry="19" fill="#FB923C" stroke="#9A3412" strokeWidth="2.4" />
      {/* Happy curved eyes */}
      <path d="M36 37 Q40 31 44 37" stroke="#27272A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <path d="M56 37 Q60 31 64 37" stroke="#27272A" strokeWidth="2.4" strokeLinecap="round" fill="none" />
      <polygon points="48,42 52,42 50,45" fill="#BE123C" />
      <path d="M44 47 Q50 53 56 47" stroke="#27272A" strokeWidth="2" strokeLinecap="round" fill="none" />
      {/* Star */}
      <path d="M84 14 L86 19 L91 20 L86 22 L84 27 L82 22 L77 20 L82 19 Z" fill="var(--color-yellow)" stroke="var(--color-amber)" strokeWidth="1.2" />
    </svg>
  );
}

export function SettingsCat() {
  return (
    <svg className="cat-bob" width="60" height="54" viewBox="0 0 92 82" fill="none" aria-hidden="true">
      <path d="M22 32 L18 10 L36 22 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" strokeLinejoin="round" />
      <path d="M70 32 L74 10 L56 22 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" strokeLinejoin="round" />
      <ellipse cx="46" cy="40" rx="25" ry="20" fill="#FB923C" stroke="#9A3412" strokeWidth="2.3" />
      <g className="cat-eyes">
        <circle cx="36" cy="38" r="3.5" fill="#27272A" />
        <circle cx="56" cy="38" r="3.5" fill="#27272A" />
        <circle cx="35" cy="37" r="1.2" fill="#FFFFFF" />
        <circle cx="55" cy="37" r="1.2" fill="#FFFFFF" />
      </g>
      <polygon points="44,44 48,44 46,47" fill="#BE123C" />
      <ellipse cx="30" cy="64" rx="8" ry="5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2" />
      <ellipse cx="62" cy="64" rx="8" ry="5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2" />
      {/* Cute yellow bell on collar */}
      <path d="M28 56 Q46 62 64 56" stroke="#EA580C" strokeWidth="4" strokeLinecap="round" fill="none" />
      <circle cx="46" cy="61" r="5" fill="var(--color-yellow)" stroke="var(--color-amber)" strokeWidth="1.6" />
    </svg>
  );
}

export function HuggingFrameCat() {
  return (
    <div style={{ display: "flex", justifyContent: "center", marginBottom: -14, position: "relative", zIndex: 2, pointerEvents: "none" }} aria-hidden="true">
      <svg className="cat-bob" width="156" height="72" viewBox="0 0 180 82" fill="none">
        {/* Tail peeking on right */}
        <path
          className="cat-tail"
          d="M128 66 C152 66, 160 44, 146 34 C140 30, 134 36, 139 42"
          stroke="#EA580C"
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
        />
        {/* Ears */}
        <path d="M54 38 L48 10 L72 24 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M126 38 L132 10 L108 24 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.6" strokeLinejoin="round" />
        <path d="M56 32 L53 17 L67 26 Z" fill="#FDE68A" />
        <path d="M124 32 L127 17 L113 26 Z" fill="#FDE68A" />
        {/* Head */}
        <ellipse cx="90" cy="44" rx="38" ry="26" fill="#FB923C" stroke="#9A3412" strokeWidth="2.6" />
        {/* Forehead stripes */}
        <path d="M90 19 L90 27 M80 21 L82 28 M100 21 L98 28" stroke="#9A3412" strokeWidth="2.5" strokeLinecap="round" />
        {/* Rosy cheeks */}
        <ellipse cx="64" cy="49" rx="6" ry="3.5" fill="#FDBA74" opacity="0.9" />
        <ellipse cx="116" cy="49" rx="6" ry="3.5" fill="#FDBA74" opacity="0.9" />
        {/* Happy sparkling eyes */}
        <g className="cat-eyes">
          <circle cx="74" cy="42" r="4.5" fill="#27272A" />
          <circle cx="106" cy="42" r="4.5" fill="#27272A" />
          <circle cx="72.5" cy="40.3" r="1.5" fill="#FFFFFF" />
          <circle cx="104.5" cy="40.3" r="1.5" fill="#FFFFFF" />
        </g>
        <polygon points="87,48 93,48 90,52" fill="#BE123C" />
        <path d="M83 54 Q86.5 58 90 53.5 Q93.5 58 97 54" stroke="#27272A" strokeWidth="2.2" strokeLinecap="round" fill="none" />
        {/* Whiskers */}
        <g stroke="#9A3412" strokeWidth="1.6" strokeLinecap="round">
          <line x1="42" y1="43" x2="56" y2="45" />
          <line x1="41" y1="50" x2="56" y2="50" />
          <line x1="138" y1="43" x2="124" y2="45" />
          <line x1="139" y1="50" x2="124" y2="50" />
        </g>
        {/* Two chubby paws hugging the top border of the evaluation frame */}
        <ellipse cx="46" cy="68" rx="14" ry="8.5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.6" />
        <ellipse cx="134" cy="68" rx="14" ry="8.5" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.6" />
        <path d="M41 68 L41 73 M46 69 L46 74 M51 68 L51 73" stroke="#9A3412" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M129 68 L129 73 M134 69 L134 74 M139 68 L139 73" stroke="#9A3412" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function CalendarCornerCat() {
  return (
    <div
      style={{
        position: "absolute",
        right: -24,
        bottom: -16,
        zIndex: 3,
        pointerEvents: "none",
      }}
      aria-hidden="true"
    >
      <svg className="cat-bob" width="112" height="98" viewBox="0 0 130 114" fill="none">
        {/* Curled tail wrapping around the bottom-right */}
        <path
          className="cat-tail"
          d="M92 94 C118 96, 124 72, 110 62 C104 57, 98 64, 103 70"
          stroke="#EA580C"
          strokeWidth="9"
          strokeLinecap="round"
          fill="none"
        />
        {/* Body tucked at the corner */}
        <ellipse cx="76" cy="76" rx="28" ry="24" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" />
        <ellipse cx="72" cy="80" rx="14" ry="13" fill="#FFF7ED" />
        {/* Ears */}
        <g className="cat-ear-left">
          <path d="M44 40 L38 14 L60 28 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M46 34 L43 20 L55 29 Z" fill="#FDE68A" />
        </g>
        <g className="cat-ear-right">
          <path d="M96 36 L104 12 L82 26 Z" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M94 31 L98 18 L86 27 Z" fill="#FDE68A" />
        </g>
        {/* Head tilted slightly inward */}
        <ellipse cx="72" cy="46" rx="30" ry="23" fill="#FB923C" stroke="#9A3412" strokeWidth="2.5" />
        {/* Forehead stripes */}
        <path d="M72 24 L72 31 M64 26 L66 32 M80 26 L78 32" stroke="#9A3412" strokeWidth="2.3" strokeLinecap="round" />
        {/* Rosy cheeks */}
        <ellipse cx="52" cy="51" rx="5" ry="3" fill="#FDBA74" opacity="0.9" />
        <ellipse cx="92" cy="51" rx="5" ry="3" fill="#FDBA74" opacity="0.9" />
        {/* Eyes */}
        <g className="cat-eyes">
          <circle cx="60" cy="44" r="4" fill="#27272A" />
          <circle cx="84" cy="44" r="4" fill="#27272A" />
          <circle cx="58.7" cy="42.5" r="1.3" fill="#FFFFFF" />
          <circle cx="82.7" cy="42.5" r="1.3" fill="#FFFFFF" />
        </g>
        {/* Nose & happy smile */}
        <polygon points="69,49 75,49 72,53" fill="#BE123C" />
        <path d="M66 55 Q69 58 72 54 Q75 58 78 55" stroke="#27272A" strokeWidth="2" strokeLinecap="round" fill="none" />
        {/* Whiskers */}
        <g stroke="#9A3412" strokeWidth="1.5" strokeLinecap="round">
          <line x1="36" y1="46" x2="47" y2="48" />
          <line x1="36" y1="52" x2="47" y2="52" />
          <line x1="108" y1="45" x2="97" y2="47" />
          <line x1="108" y1="51" x2="97" y2="51" />
        </g>
        {/* Left paw hugging the bottom edge of the calendar */}
        <ellipse cx="38" cy="86" rx="13" ry="8" transform="rotate(-12 38 86)" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.5" />
        <path d="M33 85 L34 90 M38 86 L39 91 M43 85 L44 90" stroke="#9A3412" strokeWidth="1.5" strokeLinecap="round" />
        {/* Upper paw hugging the right edge of the calendar */}
        <ellipse cx="44" cy="64" rx="12" ry="7.5" transform="rotate(20 44 64)" fill="#FFF7ED" stroke="#9A3412" strokeWidth="2.5" />
        <path d="M39 62 L38 67 M44 64 L43 69 M49 65 L48 70" stroke="#9A3412" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    </div>
  );
}
