import { useCallback, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import "./chips.css";

export interface ChipItem {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
  disabled?: boolean;
  ariaLabel?: string;
}

interface ChipsBaseProps {
  items: ChipItem[];
  allowDeselect?: boolean;
  size?: "sm" | "md";
  ariaLabel?: string;
  theme?: "light" | "dark";
  className?: string;
}

export interface ChipsSingleProps extends ChipsBaseProps {
  mode?: "single";
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
  onAction?: (id: string) => void;
}

export interface ChipsMultiProps extends ChipsBaseProps {
  mode: "multiple";
  value?: string[];
  defaultValue?: string[];
  onChange?: (value: string[]) => void;
  onAction?: (id: string) => void;
}

export interface ChipsActionProps extends ChipsBaseProps {
  mode: "action";
  value?: never;
  defaultValue?: never;
  onChange?: never;
  onAction: (id: string) => void;
}

export type ChipsProps = ChipsSingleProps | ChipsMultiProps | ChipsActionProps;

const SPRING = { type: "spring", stiffness: 600, damping: 28, mass: 0.7 } as const;

export function Chips(props: ChipsProps) {
  const {
    items,
    allowDeselect = false,
    size = "md",
    ariaLabel = "Options",
    theme,
    className,
  } = props;

  const mode = props.mode ?? "single";
  const reduced = useReducedMotion();

  const [internalSingle, setInternalSingle] = useState<string | null>(
    props.mode !== "multiple" && props.mode !== "action" ? (props.defaultValue ?? null) : null,
  );
  const [internalMulti, setInternalMulti] = useState<string[]>(
    props.mode === "multiple" ? (props.defaultValue ?? []) : [],
  );

  const isSelected = useCallback(
    (id: string): boolean => {
      if (props.mode === "action") return false;
      if (props.mode === "multiple") {
        const val = props.value !== undefined ? props.value : internalMulti;
        return val.includes(id);
      }
      const val = props.value !== undefined ? props.value : internalSingle;
      return val === id;
    },
    [props.mode, props.value, internalSingle, internalMulti],
  );

  const handleClick = (item: ChipItem) => {
    if (item.disabled) return;
    if (props.mode === "action") {
      props.onAction(item.id);
      return;
    }
    if (props.mode === "multiple") {
      const current = props.value !== undefined ? props.value : internalMulti;
      const exists = current.includes(item.id);
      const next = exists ? current.filter((x) => x !== item.id) : [...current, item.id];
      if (props.value === undefined) setInternalMulti(next);
      props.onChange?.(next);
      props.onAction?.(item.id);
      return;
    }
    const current = props.value !== undefined ? props.value : internalSingle;
    const next = current === item.id ? (allowDeselect ? null : current) : item.id;
    if (props.value === undefined) setInternalSingle(next);
    props.onChange?.(next);
    props.onAction?.(item.id);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (!step) return;
    event.preventDefault();
    const container = event.currentTarget.parentElement;
    if (!container) return;
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    const pos = buttons.indexOf(event.currentTarget);
    if (pos === -1 || buttons.length === 0) return;
    buttons[(pos + step + buttons.length) % buttons.length]?.focus();
  };

  const liftPx = size === "sm" ? 3 : 4;

  return (
    <div
      className={["pchips", `pchips--${size}`, className].filter(Boolean).join(" ")}
      data-theme={theme ?? undefined}
    >
      <div
        className="pchips__list"
        role={mode === "action" ? "group" : "listbox"}
        aria-multiselectable={mode === "multiple" ? true : undefined}
        aria-label={ariaLabel}
      >
        {items.map((item) => {
          const on = isSelected(item.id);
          return (
            <motion.button
              key={item.id}
              type="button"
              role={mode === "action" ? undefined : "option"}
              aria-selected={mode === "action" ? undefined : on}
              aria-label={item.ariaLabel ?? item.label}
              disabled={item.disabled}
              data-selected={on || undefined}
              className="pchips__chip"
              onClick={() => handleClick(item)}
              onKeyDown={onKeyDown}
              initial={false}
              animate={
                reduced
                  ? undefined
                  : {
                      y: on ? liftPx - 1 : 0,
                    }
              }
              whileHover={reduced || item.disabled || on ? undefined : { y: -2 }}
              whileTap={reduced || item.disabled ? undefined : { y: liftPx, scale: 0.98 }}
              transition={SPRING}
            >
              {item.icon && <span className="pchips__icon" aria-hidden="true">{item.icon}</span>}
              <span className="pchips__label">{item.label}</span>
              {item.badge !== undefined && (
                <span className="pchips__badge">{item.badge}</span>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
}

export default Chips;
