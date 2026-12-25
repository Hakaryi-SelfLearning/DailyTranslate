import "./ai-speaking-robot.css";

export type RobotSpeakingState = "idle" | "listening" | "thinking" | "speaking";

interface AiSpeakingRobotProps {
  state: RobotSpeakingState;
  reduced?: boolean;
}

export function AiSpeakingRobot({ state, reduced = false }: AiSpeakingRobotProps) {
  return (
    <div
      className={`dt-spk-stage dt-spk-stage--${state}${reduced ? " dt-spk-stage--reduced" : ""}`}
      aria-hidden="true"
    >
      <svg
        className="dt-spk-stage__svg"
        viewBox="0 0 160 152"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Expanding listening ripple rings */}
        <circle
          className="dt-spk__ripple dt-spk__ripple--1"
          cx="80"
          cy="78"
          r="46"
          stroke="#10b981"
          strokeWidth="2.5"
        />
        <circle
          className="dt-spk__ripple dt-spk__ripple--2"
          cx="80"
          cy="78"
          r="46"
          stroke="#34d399"
          strokeWidth="2"
        />

        {/* Sound wave arcs while speaking */}
        <g className="dt-spk__wave dt-spk__wave--1">
          <path
            d="M28 63C21 72 21 86 28 95"
            stroke="#ec4899"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M132 63C139 72 139 86 132 95"
            stroke="#ec4899"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
        <g className="dt-spk__wave dt-spk__wave--2">
          <path
            d="M18 55C8 69 8 89 18 103"
            stroke="#f472b6"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="M142 55C152 69 152 89 142 103"
            stroke="#f472b6"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>

        {/* Mini thought bubble while thinking */}
        {state === "thinking" && (
          <g>
            <rect x="112" y="18" width="38" height="24" rx="12" fill="#ffffff" opacity="0.96" />
            <circle cx="110" cy="44" r="4" fill="#ffffff" opacity="0.92" />
            <circle className="dt-spk__think-dot dt-spk__think-dot--1" cx="122" cy="30" r="2.8" fill="#fbbf24" />
            <circle className="dt-spk__think-dot dt-spk__think-dot--2" cx="131" cy="30" r="2.8" fill="#f59e0b" />
            <circle className="dt-spk__think-dot dt-spk__think-dot--3" cx="140" cy="30" r="2.8" fill="#ec4899" />
          </g>
        )}

        {/* Cute robot head & antenna */}
        <g className="dt-spk__head">
          {/* Antenna */}
          <rect x="77.5" y="25" width="5" height="16" rx="2.5" fill="#facc15" />
          <circle
            className="dt-spk__antenna-glow"
            cx="80"
            cy="20"
            r="10"
            fill="#fde047"
          />
          <circle cx="80" cy="20" r="5.5" fill="#fbbf24" />

          {/* Left earcup */}
          <rect className="dt-spk__earcup" x="34" y="61" width="10" height="26" rx="5" fill="#ec4899" />
          <rect x="41" y="66" width="6" height="16" rx="2.5" fill="#1e293b" />

          {/* Right earcup */}
          <rect className="dt-spk__earcup" x="116" y="61" width="10" height="26" rx="5" fill="#ec4899" />
          <rect x="113" y="66" width="6" height="16" rx="2.5" fill="#1e293b" />

          {/* White rounded robot head */}
          <rect x="44" y="42" width="72" height="58" rx="21" fill="#ffffff" />
          <path
            d="M54 94C61 98 99 98 106 94C102 98 92 100 80 100C68 100 58 98 54 94Z"
            fill="#e2e8f0"
          />

          {/* Dark navy visor */}
          <rect x="53" y="54" width="54" height="34" rx="12" fill="#1e293b" />

          {/* Eyes */}
          <g className="dt-spk__eyes-group">
            {state === "speaking" ? (
              <>
                {/* Happy smiling eyes ^ ^ */}
                <path
                  d="M62 68C64.5 63.5 70.5 63.5 73 68"
                  stroke="#34d399"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
                <path
                  d="M87 68C89.5 63.5 95.5 63.5 98 68"
                  stroke="#34d399"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                />
              </>
            ) : (
              <>
                <rect
                  className="dt-spk__eye"
                  x="62.5"
                  y="62"
                  width="8.5"
                  height={state === "listening" ? "11" : "9.5"}
                  rx="4.25"
                  fill={state === "listening" ? "#6ee7b7" : "#34d399"}
                />
                <rect
                  className="dt-spk__eye"
                  x="89"
                  y="62"
                  width="8.5"
                  height={state === "listening" ? "11" : "9.5"}
                  rx="4.25"
                  fill={state === "listening" ? "#6ee7b7" : "#34d399"}
                />
              </>
            )}
          </g>

          {/* Mouth: talking equalizer when speaking, cute smile otherwise */}
          {state === "speaking" ? (
            <g>
              <rect className="dt-spk__bar dt-spk__bar--1" x="67" y="75.5" width="3.5" height="8" rx="1.75" fill="#34d399" />
              <rect className="dt-spk__bar dt-spk__bar--2" x="72.6" y="74" width="3.5" height="11" rx="1.75" fill="#6ee7b7" />
              <rect className="dt-spk__bar dt-spk__bar--3" x="78.2" y="73" width="3.5" height="13" rx="1.75" fill="#34d399" />
              <rect className="dt-spk__bar dt-spk__bar--4" x="83.8" y="74" width="3.5" height="11" rx="1.75" fill="#6ee7b7" />
              <rect className="dt-spk__bar dt-spk__bar--5" x="89.4" y="75.5" width="3.5" height="8" rx="1.75" fill="#34d399" />
            </g>
          ) : state === "listening" ? (
            <circle cx="80" cy="79" r="3.4" fill="#6ee7b7" />
          ) : state === "thinking" ? (
            <path
              d="M74 79.5H86"
              stroke="#fbbf24"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          ) : (
            <path
              d="M73 77.5C75.5 81 84.5 81 87 77.5"
              stroke="#34d399"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          )}

          {/* Rosy cheeks */}
          <circle cx="60" cy="76" r="2.8" fill="#f472b6" opacity={state === "speaking" ? "0.7" : "0.42"} />
          <circle cx="100" cy="76" r="2.8" fill="#f472b6" opacity={state === "speaking" ? "0.7" : "0.42"} />
        </g>

        {/* Cute robot shoulders / body base */}
        <rect x="52" y="106" width="56" height="24" rx="12" fill="#cbd5e1" />
        <rect x="64" y="114" width="32" height="8" rx="4" fill="#1e293b" />
        <circle
          cx="80"
          cy="118"
          r="2.6"
          fill={
            state === "listening"
              ? "#34d399"
              : state === "thinking"
                ? "#fbbf24"
                : "#f472b6"
          }
        />

        {/* Desk bar */}
        <rect x="36" y="130" width="88" height="6" rx="3" fill="#1e293b" opacity="0.88" />
      </svg>
    </div>
  );
}
