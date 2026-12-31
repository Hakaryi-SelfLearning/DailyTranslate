import { useEffect, useState } from "react";
import Snowfall from "react-snowfall";
import type { Theme } from "../hooks/useTheme";

interface ChristmasSceneOverlayProps {
  theme?: Theme;
}

const FALLBACK_BG_URL = "/stitch-xmas-bg.webp";

export function ChristmasSceneOverlay({ theme = "dark" }: ChristmasSceneOverlayProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );
  const [hideBg, setHideBg] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const isDark = theme === "dark";

  return (
    <>
      {/* Local Christmas Background (no external 403 image URL) */}
      {!hideBg && (
        <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-0">
          <img
            src={FALLBACK_BG_URL}
            alt=""
            onError={() => setHideBg(true)}
            className="xmas-bg-animated w-full h-full object-cover opacity-5 dark:opacity-25"
          />
        </div>
      )}

      {/* Snowfall Effect */}
      {!prefersReducedMotion && (
        <Snowfall
          color={isDark ? "#ffffff" : "#93c5fd"}
          snowflakeCount={65}
          radius={[1.2, 3.4]}
          speed={[0.5, 1.5]}
          wind={[-0.35, 0.7]}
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
    </>
  );
}
