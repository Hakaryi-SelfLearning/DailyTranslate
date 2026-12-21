import { useEffect, useState } from "react";
import Snowfall from "react-snowfall";
import type { Theme } from "../hooks/useTheme";

interface ChristmasSceneOverlayProps {
  theme?: Theme;
}

const STITCH_BG_URL =
  "https://lh3.googleusercontent.com/aida/ALJJyrDbm3B01RTLKF5bmDRNFrIwC77zQ2Oy1QC_gpqzXUTcYAea0aEub-eJ_wlTuAh18xGm-_zV9DGBkZahSn1Vz3kve3-o__G42xzQkn6Yulo5PgxtqlfrvxlLHjDPZl9rLl6bOgNM9_kbO-jLzPEnrsKGKdDCEQjpAiH6b_tgamUNyTgjnsdIkKPQPUwEPkI-TR_l3Sj6VmNKYajxVkseRCgzgxcuqJ0f8W7a36BuE2i2c1aq2z-PEwhrUUSSYVI";

const FALLBACK_BG_URL = "/stitch-xmas-bg.webp";

export function ChristmasSceneOverlay({ theme = "dark" }: ChristmasSceneOverlayProps) {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false
  );
  const [bgSrc, setBgSrc] = useState<string>(STITCH_BG_URL);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const isDark = theme === "dark";

  return (
    <>
      {/* Stitch Animated Christmas Background */}
      <div aria-hidden="true" className="fixed inset-0 pointer-events-none overflow-hidden z-0">
        <img
          src={bgSrc}
          alt=""
          onError={() => {
            if (bgSrc !== FALLBACK_BG_URL) {
              setBgSrc(FALLBACK_BG_URL);
            }
          }}
          className="xmas-bg-animated w-full h-full object-cover opacity-5 dark:opacity-25"
        />
      </div>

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
