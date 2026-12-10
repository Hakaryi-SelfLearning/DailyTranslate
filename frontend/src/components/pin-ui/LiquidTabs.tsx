import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { LayoutGroup, motion, useReducedMotion, type Transition } from "motion/react";
import "./liquid-tabs.css";

export interface LiquidTabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  badge?: string | number;
  disabled?: boolean;
}

export interface LiquidTabsProps {
  items: LiquidTabItem[];
  value: string;
  onChange: (id: string) => void;
  layoutId: string;
  size?: "sm" | "md";
  ariaLabel?: string;
  theme?: "light" | "dark";
  className?: string;
}

const blobSpring: Transition = { type: "spring", visualDuration: 0.48, bounce: 0.14 };

export function LiquidTabs({
  items,
  value,
  onChange,
  layoutId,
  size = "md",
  ariaLabel = "Tabs",
  theme,
  className,
}: LiquidTabsProps) {
  const reduced = useReducedMotion();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gooId = `pltabs-goo-${uid}`;

  const rootRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [blob, setBlob] = useState<{ x: number; w: number } | null>(null);

  const measure = useCallback(() => {
    const root = rootRef.current;
    const el = tabRefs.current[value];
    if (!root || !el) return;
    const r = root.getBoundingClientRect();
    const t = el.getBoundingClientRect();
    setBlob({ x: t.left - r.left, w: t.width });
  }, [value]);

  useLayoutEffect(measure, [measure, items, size]);

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    if (rootRef.current) ro.observe(rootRef.current);
    Object.values(tabRefs.current).forEach((el) => el && ro.observe(el));
    document.fonts?.ready.then(measure).catch(() => {});
    return () => ro.disconnect();
  }, [measure, items]);

  const onTabKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabled = items.filter((item) => !item.disabled);
    if (enabled.length === 0) return;

    let target: LiquidTabItem | undefined;
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const dir = e.key === "ArrowRight" ? 1 : -1;
      for (let step = 1; step <= items.length; step++) {
        const candidate = items[(index + dir * step + items.length) % items.length];
        if (candidate && !candidate.disabled) {
          target = candidate;
          break;
        }
      }
    } else if (e.key === "Home") {
      target = enabled[0];
    } else if (e.key === "End") {
      target = enabled[enabled.length - 1];
    }

    if (!target) return;
    e.preventDefault();
    onChange(target.id);
    tabRefs.current[target.id]?.focus();
  };

  const tabHeight = size === "sm" ? 36 : 44;

  return (
    <LayoutGroup id={`pltabs-${uid}`}>
      <div
        ref={rootRef}
        className={["pltabs", `pltabs--${size}`, className].filter(Boolean).join(" ")}
        data-theme={theme ?? undefined}
        style={{ height: tabHeight }}
      >
        <svg aria-hidden="true" className="pltabs__defs">
          <defs>
            <filter id={gooId} x="-10%" y="-15%" width="120%" height="130%" colorInterpolationFilters="sRGB">
              <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur" />
              <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7" />
            </filter>
          </defs>
        </svg>

        <div aria-hidden="true" className="pltabs__strip" />

        <div aria-hidden="true" className="pltabs__surface">
          <div className="pltabs__gooLayer" style={{ filter: `url(#${gooId})` }}>
            <div className="pltabs__rail" />
            {blob && (
              <motion.div
                className="pltabs__blob"
                initial={false}
                animate={{ x: blob.x, width: blob.w }}
                transition={reduced ? { duration: 0 } : blobSpring}
              />
            )}
          </div>
        </div>

        <div role="tablist" aria-label={ariaLabel} className="pltabs__tabs">
          {items.map((item, i) => {
            const isActive = item.id === value;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  tabRefs.current[item.id] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                disabled={item.disabled}
                tabIndex={isActive ? 0 : -1}
                onClick={() => !item.disabled && onChange(item.id)}
                onKeyDown={(e) => onTabKeyDown(e, i)}
                className="pltabs__tab"
                data-active={isActive}
              >
                {item.icon && <span className="pltabs__tabIcon" aria-hidden="true">{item.icon}</span>}
                <span className="pltabs__tabLabel">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="pltabs__badge" data-active={isActive}>
                    {item.badge}
                  </span>
                )}
                {isActive && (
                  <motion.span
                    layoutId={layoutId}
                    className="pltabs__underline"
                    transition={reduced ? { duration: 0 } : blobSpring}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </LayoutGroup>
  );
}

export default LiquidTabs;
