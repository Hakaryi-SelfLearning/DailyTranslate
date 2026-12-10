import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Search, X } from "lucide-react";
import "./search-card.css";

export interface SearchCardProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  resultCount?: number;
  resultLabel?: string;
  onClear?: () => void;
  shortcut?: boolean;
  ariaLabel?: string;
  theme?: "light" | "dark";
  className?: string;
}

const ease = [0.23, 1, 0.32, 1] as const;
const smooth = { duration: 0.26, ease: [0.65, 0, 0.35, 1] as const };
const fade = { duration: 0.16, ease };

function CountBadge({ value, label }: { value: number; label?: string }) {
  return (
    <span className="psearch__badge" aria-live="polite">
      <span className="psearch__count">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={value}
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -10, opacity: 0 }}
            transition={smooth}
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
      {label && <span className="psearch__badgeLabel">{label}</span>}
    </span>
  );
}

export function SearchCard({
  value,
  onChange,
  placeholder = "Tìm kiếm...",
  resultCount,
  resultLabel,
  onClear,
  shortcut = false,
  ariaLabel = "Search",
  theme,
  className,
}: SearchCardProps) {
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const [mac, setMac] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);

  useEffect(() => {
    if (!shortcut) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (document.activeElement === inputRef.current) {
          inputRef.current?.blur();
        } else {
          inputRef.current?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shortcut]);

  const handleClear = () => {
    onChange("");
    onClear?.();
    inputRef.current?.focus();
  };

  return (
    <div
      className={["psearch", focused ? "psearch--focused" : "", className].filter(Boolean).join(" ")}
      data-theme={theme ?? undefined}
    >
      <motion.div
        className="psearch__card"
        initial={reduced ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease }}
        onClick={() => inputRef.current?.focus()}
      >
        <div className="psearch__bar">
          <span className="psearch__glass" aria-hidden="true">
            <Search size={17} strokeWidth={2.2} />
          </span>

          <input
            ref={inputRef}
            type="search"
            value={value}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && value) {
                e.preventDefault();
                handleClear();
              }
            }}
            placeholder={placeholder}
            aria-label={ariaLabel}
            className="psearch__input"
          />

          {resultCount !== undefined && <CountBadge value={resultCount} label={resultLabel} />}

          <AnimatePresence mode="popLayout" initial={false}>
            {value ? (
              <motion.button
                key="clear"
                type="button"
                aria-label="Xóa tìm kiếm"
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, rotate: -45 }}
                animate={{ opacity: 1, scale: 1, rotate: 0 }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.7, rotate: -45 }}
                transition={{ duration: 0.22, ease }}
                whileTap={reduced ? undefined : { scale: 0.88 }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleClear();
                }}
                className="psearch__close"
              >
                <X size={14} strokeWidth={2.4} />
              </motion.button>
            ) : shortcut && !focused ? (
              <motion.kbd
                key="kbd"
                initial={{ opacity: 0, scale: 0.88 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.88 }}
                transition={fade}
                className="psearch__kbd"
              >
                {mac ? "⌘K" : "Ctrl K"}
              </motion.kbd>
            ) : null}
          </AnimatePresence>
        </div>
      </motion.div>
    </div>
  );
}

export default SearchCard;
