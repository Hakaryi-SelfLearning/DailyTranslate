import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import "./selection-list.css";

export interface SelectionListOption {
  id: string;
  title: string;
  description?: string;
  badge?: string;
  icon?: ReactNode;
  accent?: string;
  disabled?: boolean;
}

export interface SelectionListProps {
  options: SelectionListOption[];
  value: string | null;
  onChange: (id: string) => void;
  ariaLabel?: string;
  theme?: "light" | "dark";
  className?: string;
}

const SNAP_T = {
  duration: 0.3,
  times: [0, 0.55, 0.78, 1],
  ease: [
    [0.55, 0, 1, 0.45],
    [0.22, 1, 0.36, 1],
    [0.45, 0, 0.55, 1],
  ] as [number, number, number, number][],
};
const RELEASE_T = { type: "spring" as const, stiffness: 520, damping: 24 };
const FILL_T = { duration: 0.34, ease: [0.32, 0.72, 0, 1] as const };
const POP_T = { type: "spring" as const, stiffness: 600, damping: 18 };

const PULL = 2.5;
const TEASE = 0.75;

export function SelectionList({
  options,
  value,
  onChange,
  ariaLabel = "Options",
  theme,
  className,
}: SelectionListProps) {
  const reduced = useReducedMotion() ?? false;
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const n = options.length;
    if (n === 0) return;
    const step = ({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    let nextIndex: number | null = null;
    if (step) {
      nextIndex = (index + step + n) % n;
    } else if (e.key === "Home") {
      nextIndex = 0;
    } else if (e.key === "End") {
      nextIndex = n - 1;
    }
    if (nextIndex === null) return;
    e.preventDefault();
    const nextOpt = options[nextIndex];
    rowRefs.current[nextIndex]?.focus();
    if (nextOpt && !nextOpt.disabled) {
      onChange(nextOpt.id);
    }
  };

  return (
    <div
      className={["psel", className].filter(Boolean).join(" ")}
      data-theme={theme ?? undefined}
    >
      <div className="psel__list" role="radiogroup" aria-label={ariaLabel}>
        {options.map((opt, i) => {
          const isSelected = value === opt.id;
          const isHovered = hoveredId === opt.id && !opt.disabled;

          const swatchX = reduced ? 0 : isSelected ? PULL : isHovered ? TEASE : 0;
          const labelX = reduced ? 0 : isSelected ? -PULL : isHovered ? -TEASE : 0;

          return (
            <motion.button
              key={opt.id}
              ref={(el) => {
                rowRefs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isSelected}
              disabled={opt.disabled}
              className="psel__row"
              data-selected={isSelected || undefined}
              onClick={() => !opt.disabled && onChange(opt.id)}
              onPointerEnter={() => setHoveredId(opt.id)}
              onPointerLeave={() => setHoveredId((prev) => (prev === opt.id ? null : prev))}
              onKeyDown={(e) => onKeyDown(e, i)}
              initial={reduced ? false : { opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: isHovered && !isSelected && !reduced ? 2 : 0 }}
              whileTap={reduced || opt.disabled ? undefined : { scale: 0.985 }}
              transition={{ duration: 0.24, delay: reduced ? 0 : i * 0.04 }}
            >
              <motion.span
                className="psel__swatch"
                style={opt.accent ? { ["--psel-accent" as string]: opt.accent } : undefined}
                animate={{ x: swatchX }}
                transition={reduced ? { duration: 0 } : isSelected ? SNAP_T : RELEASE_T}
              >
                {opt.icon ? (
                  <motion.span
                    className="psel__swatchIcon"
                    animate={reduced ? undefined : { scale: isSelected ? 1.1 : isHovered ? 1.08 : 1 }}
                    transition={POP_T}
                  >
                    {opt.icon}
                  </motion.span>
                ) : (
                  <motion.span
                    className="psel__dot"
                    animate={reduced ? undefined : { scale: isSelected ? 1 : isHovered ? 1.2 : 0.85 }}
                    transition={POP_T}
                  />
                )}
              </motion.span>

              <motion.span
                className="psel__label"
                data-hovered={isHovered || undefined}
                animate={{ x: labelX }}
                transition={reduced ? { duration: 0 } : isSelected ? SNAP_T : RELEASE_T}
              >
                <motion.span
                  className="psel__fill"
                  aria-hidden="true"
                  style={opt.accent ? { background: opt.accent } : undefined}
                  initial={false}
                  animate={{
                    clipPath: isSelected ? "inset(0% 0% 0% 0%)" : "inset(0% 100% 0% 0%)",
                  }}
                  transition={reduced ? { duration: 0 } : FILL_T}
                />
                <span className="psel__textWrap">
                  <span className="psel__titleRow">
                    <span className="psel__title">{opt.title}</span>
                    {opt.badge && <span className="psel__badge">{opt.badge}</span>}
                  </span>
                  {opt.description && <span className="psel__desc">{opt.description}</span>}
                </span>
              </motion.span>
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

export default SelectionList;
