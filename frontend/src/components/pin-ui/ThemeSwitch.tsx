import { useEffect, useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import {
  createThemeSwitch,
  type EffectName,
  type ThemeName,
  type ThemeSwitchEngine,
} from "./theme-switch-engine";
import "./theme-switch.css";

export type ThemeSwitchTheme = ThemeName;
export type ThemeSwitchEffect = EffectName;

export interface ThemeSwitchProps {
  theme: ThemeName;
  onToggle: () => void;
  effect?: EffectName;
  showEffectPicker?: boolean;
  onEffectChange?: (effect: EffectName) => void;
  size?: "sm" | "md";
  ariaLabel?: string;
  className?: string;
}

const EFFECTS: { value: EffectName; label: string }[] = [
  { value: "droplet", label: "Droplet" },
  { value: "rain", label: "Rain" },
  { value: "diwali", label: "Diwali" },
];

function MoonSunIcon({ size = 20 }: { size?: number }) {
  return (
    <>
      <svg className="pts__icon pts__icon--moon" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M20.985 12.486C20.8913 14.2221 20.2967 15.894 19.2731 17.2994C18.2495 18.7048 16.8407 19.7837 15.217 20.4055C13.5934 21.0274 11.8243 21.1656 10.1238 20.8035C8.42322 20.4414 6.86395 19.5945 5.63446 18.3652C4.40497 17.1358 3.55789 15.5766 3.19562 13.8761C2.83334 12.1756 2.97139 10.4065 3.59308 8.78282C4.21476 7.15909 5.29346 5.75019 6.69877 4.72644C8.10409 3.70268 9.77586 3.1079 11.512 3.014C11.917 2.992 12.129 3.474 11.914 3.817C11.1949 4.96755 10.887 6.32787 11.0405 7.67595C11.194 9.02403 11.7999 10.2803 12.7593 11.2397C13.7187 12.1991 14.975 12.805 16.323 12.9585C17.6711 13.112 19.0314 12.8041 20.182 12.085C20.526 11.87 21.007 12.081 20.985 12.486Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <svg className="pts__icon pts__icon--sun" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2V4M12 20V22M4.93 4.93L6.34 6.34M17.66 17.66L19.07 19.07M2 12H4M20 12H22M6.34 17.66L4.93 19.07M19.07 4.93L17.66 6.34" />
        </g>
      </svg>
    </>
  );
}

export function ThemeSwitch({
  theme,
  onToggle,
  effect: controlledEffect = "droplet",
  showEffectPicker = false,
  onEffectChange,
  size = "sm",
  ariaLabel,
  className,
}: ThemeSwitchProps) {
  const reduced = useReducedMotion();
  const [pulseCount, setPulseCount] = useState(0);

  if (!showEffectPicker) {
    const label = ariaLabel ?? `Chuyển sang chế độ ${theme === "dark" ? "sáng" : "tối"}`;
    const iconSize = size === "sm" ? 18 : 22;
    return (
      <div
        className={["pts-compact", `pts-compact--${size}`, className].filter(Boolean).join(" ")}
        data-theme={theme}
      >
        <motion.button
          type="button"
          className="pts__toggle pts__toggle--compact"
          aria-label={label}
          title={label}
          onClick={() => {
            setPulseCount((c) => c + 1);
            onToggle();
          }}
          whileTap={reduced ? undefined : { scale: 0.9 }}
          transition={{ type: "spring", stiffness: 520, damping: 24 }}
        >
          {pulseCount > 0 && !reduced && (
            <motion.span
              key={pulseCount}
              className="pts__compactRipple"
              aria-hidden="true"
              initial={{ scale: 0.65, opacity: 0.7 }}
              animate={{ scale: 1.75, opacity: 0 }}
              transition={{ duration: 0.48, ease: [0.23, 1, 0.32, 1] }}
            />
          )}
          <MoonSunIcon size={iconSize} />
        </motion.button>
      </div>
    );
  }

  return (
    <ThemeSwitchScene
      theme={theme}
      onToggle={onToggle}
      defaultEffect={controlledEffect}
      onEffectChange={onEffectChange}
      ariaLabel={ariaLabel}
      className={className}
    />
  );
}

function ThemeSwitchScene({
  theme,
  onToggle,
  defaultEffect,
  onEffectChange,
  ariaLabel,
  className,
}: {
  theme: ThemeName;
  onToggle: () => void;
  defaultEffect: EffectName;
  onEffectChange?: (effect: EffectName) => void;
  ariaLabel?: string;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const fxRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ThemeSwitchEngine | null>(null);
  const [effect, setEffect] = useState<EffectName>(defaultEffect);
  const name = useId();

  const effectRef = useRef(effect);
  const onToggleRef = useRef(onToggle);
  useEffect(() => {
    effectRef.current = effect;
    onToggleRef.current = onToggle;
  }, [effect, onToggle]);

  useEffect(() => {
    const root = rootRef.current;
    const button = buttonRef.current;
    const fx = fxRef.current;
    if (!root || !button || !fx) return;
    const engine = createThemeSwitch({
      root,
      button,
      fx,
      effect: () => effectRef.current,
      onCommit: () => onToggleRef.current(),
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || engineRef.current?.busy()) return;
    root.dataset.theme = theme;
    const label = ariaLabel ?? `Switch to ${theme === "dark" ? "light" : "dark"} theme`;
    buttonRef.current?.setAttribute("aria-label", label);
  }, [theme, ariaLabel]);

  useEffect(() => {
    if (effect !== "diwali") return;
    const run = () => engineRef.current?.prepare();
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(run, { timeout: 1500 });
      return () => window.cancelIdleCallback(idle);
    }
    const timer = globalThis.setTimeout(run, 200);
    return () => globalThis.clearTimeout(timer);
  }, [effect]);

  const pick = (value: EffectName) => {
    setEffect(value);
    onEffectChange?.(value);
  };

  return (
    <div
      ref={rootRef}
      className={["pts", className].filter(Boolean).join(" ")}
      data-theme={theme}
      data-effect={effect}
    >
      <div className="pts__stage">
        <button
          ref={buttonRef}
          type="button"
          className="pts__toggle"
          aria-label={ariaLabel ?? `Switch to ${theme === "dark" ? "light" : "dark"} theme`}
        >
          <MoonSunIcon size={24} />
        </button>

        <fieldset className="pts__effects" data-pts-target="">
          <legend className="pts__sr">Theme switch effect</legend>
          <span className="pts__thumb" aria-hidden="true" />
          {EFFECTS.map((option) => (
            <label key={option.value} className="pts__option">
              <input
                type="radio"
                name={name}
                value={option.value}
                checked={effect === option.value}
                onChange={() => pick(option.value)}
              />
              <span>{option.label}</span>
            </label>
          ))}
        </fieldset>
      </div>

      <div ref={fxRef} className="pts__fx" aria-hidden="true" />
    </div>
  );
}

export default ThemeSwitch;
