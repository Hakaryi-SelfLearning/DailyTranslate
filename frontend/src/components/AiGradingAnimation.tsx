import "./ai-grading-animation.css";

interface AiGradingAnimationProps {
  reduced?: boolean;
}

export function AiGradingAnimation({ reduced = false }: AiGradingAnimationProps) {
  return (
    <div
      className={`dt-ai-anim${reduced ? " dt-ai-anim--reduced" : ""}`}
      aria-hidden="true"
    >
      <svg
        className="dt-ai-anim__svg"
        viewBox="0 0 160 124"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <filter id="dt-doc-shadow" x="-20%" y="-20%" width="140%" height="150%">
            <feDropShadow
              dx="0"
              dy="3"
              stdDeviation="3.5"
              floodColor="#be185d"
              floodOpacity="0.1"
            />
          </filter>
        </defs>

        {/* Subtle decorative twinkling dots */}
        <circle className="dt-ai-anim__dot--1" cx="84" cy="30" r="2.2" fill="#fbbf24" />
        <circle className="dt-ai-anim__dot--2" cx="149" cy="70" r="2.2" fill="#93c5fd" />

        {/* Floating white document card */}
        <g filter="url(#dt-doc-shadow)">
          <rect x="90" y="25" width="52" height="58" rx="6" fill="#ffffff" />
        </g>

        {/* Pink title bar on document */}
        <rect x="97" y="34" width="16" height="4" rx="2" fill="#f43f5e" />

        {/* 5 staggered dark-slate lines typing in sequentially */}
        <rect
          className="dt-ai-anim__doc-line dt-ai-anim__doc-line--1"
          x="118"
          y="42"
          width="17"
          height="3.2"
          rx="1.6"
          fill="#475569"
        />
        <rect
          className="dt-ai-anim__doc-line dt-ai-anim__doc-line--2"
          x="97"
          y="49"
          width="38"
          height="3.2"
          rx="1.6"
          fill="#475569"
        />
        <rect
          className="dt-ai-anim__doc-line dt-ai-anim__doc-line--3"
          x="97"
          y="56"
          width="38"
          height="3.2"
          rx="1.6"
          fill="#475569"
        />
        <rect
          className="dt-ai-anim__doc-line dt-ai-anim__doc-line--4"
          x="97"
          y="63"
          width="38"
          height="3.2"
          rx="1.6"
          fill="#475569"
        />
        <rect
          className="dt-ai-anim__doc-line dt-ai-anim__doc-line--5"
          x="97"
          y="70"
          width="24"
          height="3.2"
          rx="1.6"
          fill="#475569"
        />

        {/* Mint-green circular checkmark badge popping at top-right */}
        <g className="dt-ai-anim__check-badge">
          <circle cx="141" cy="28" r="8.5" fill="#34d399" />
          <path
            d="M137.2 28.2L139.8 30.8L145 25.4"
            stroke="#ffffff"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* Cute AI Robot head + antenna */}
        <g className="dt-ai-anim__robot-head">
          {/* Yellow antenna */}
          <rect x="46.5" y="29" width="3" height="10" rx="1.5" fill="#facc15" />
          <circle
            className="dt-ai-anim__antenna-glow"
            cx="48"
            cy="26"
            r="6.2"
            fill="#fde047"
          />
          <circle cx="48" cy="26" r="3.4" fill="#fbbf24" />

          {/* Left earcup */}
          <rect x="19" y="47" width="6" height="16" rx="3" fill="#ec4899" />
          <rect x="23" y="50" width="4" height="10" rx="1.5" fill="#1e293b" />

          {/* Right earcup */}
          <rect x="71" y="47" width="6" height="16" rx="3" fill="#ec4899" />
          <rect x="69" y="50" width="4" height="10" rx="1.5" fill="#1e293b" />

          {/* White rounded robot head */}
          <rect x="26" y="38" width="44" height="33" rx="13" fill="#ffffff" />
          <path
            d="M32 67.5C36 69.8 60 69.8 64 67.5C61.5 69.8 55.5 71 48 71C40.5 71 34.5 69.8 32 67.5Z"
            fill="#e2e8f0"
          />

          {/* Dark navy visor */}
          <rect x="32.5" y="45" width="31" height="19" rx="7.5" fill="#1e293b" />

          {/* Glowing mint-cyan eyes & tiny smile */}
          <g className="dt-ai-anim__eyes-wrap">
            <rect
              className="dt-ai-anim__eye"
              x="38.5"
              y="50.5"
              width="5.2"
              height="6.4"
              rx="2.6"
              fill="#34d399"
            />
            <rect
              className="dt-ai-anim__eye"
              x="52.3"
              y="50.5"
              width="5.2"
              height="6.4"
              rx="2.6"
              fill="#34d399"
            />
            <path
              d="M44.5 59C46 60.8 50 60.8 51.5 59"
              stroke="#34d399"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </g>
        </g>

        {/* Periwinkle-gray laptop in front of robot */}
        <rect x="25" y="71" width="46" height="27" rx="4" fill="#cbd5e1" />
        <rect x="25" y="94" width="46" height="4" rx="2" fill="#94a3b8" opacity="0.35" />
        {/* Small yellow dot logo on laptop lid */}
        <circle cx="48" cy="84" r="3.4" fill="#fbbf24" />

        {/* Dark navy desk / laptop base bar */}
        <rect x="13" y="97" width="70" height="4.5" rx="2.25" fill="#1e293b" />
      </svg>
    </div>
  );
}
