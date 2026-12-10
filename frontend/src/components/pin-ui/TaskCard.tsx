import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { animate, AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { ChevronDown } from "lucide-react";
import "./task-card.css";

export type TaskCardTone = "red" | "orange" | "blue" | "gray" | "amber" | "violet" | "green";

export interface TaskCardSubtask {
  label: string;
  done: boolean;
}

export interface TaskCardProgress {
  value: number;
  max?: number;
  label?: string;
}

export interface TaskCardProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  kpiValue?: string | number;
  kpiUnit?: string;
  badge?: string;
  badgeTone?: TaskCardTone;
  progress?: TaskCardProgress;
  subtasks?: TaskCardSubtask[];
  onToggleSubtask?: (index: number) => void;
  collapsible?: boolean;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  headerAction?: ReactNode;
  onClick?: () => void;
  children?: ReactNode;
  theme?: "light" | "dark";
  className?: string;
}

const SPRING: Transition = { type: "spring", stiffness: 500, damping: 36 };
const SOFT: Transition = { type: "spring", stiffness: 260, damping: 30 };
const EASE_OUT = [0.22, 1, 0.36, 1] as const;

const CHECK = { size: 18, view: 20, r: 8.9, stroke: 1.4 };
const ROW = { x: 22, pad: 2, h: 34 };
const FILL_R = 9.6;
const RING_EDGE = ROW.x + ROW.pad + CHECK.size / 2 - (CHECK.r + CHECK.stroke / 2) * (CHECK.size / CHECK.view);
const TREE = { top: 8, radius: 8, reach: RING_EDGE + 0.5 };

function CheckIcon({ done, reduced }: { done: boolean; reduced: boolean | null }) {
  return (
    <svg viewBox={`0 0 ${CHECK.view} ${CHECK.view}`} width={CHECK.size} height={CHECK.size} className="ptask__check" aria-hidden="true">
      <circle className="ptask__ring" cx="10" cy="10" r={CHECK.r} fill="none" strokeWidth={CHECK.stroke} />
      <motion.circle
        className="ptask__fill"
        cx="10"
        cy="10"
        initial={false}
        animate={{ r: done ? FILL_R : 0 }}
        transition={reduced ? { duration: 0 } : done ? SPRING : { duration: 0.16, ease: "easeIn" }}
      />
      <motion.path
        className="ptask__tick"
        d="M6.3 10.2l2.45 2.45 5-5.1"
        fill="none"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={false}
        animate={{ pathLength: done ? 1 : 0 }}
        transition={reduced ? { duration: 0 } : done ? { duration: 0.24, ease: "easeOut", delay: 0.06 } : { duration: 0.12, ease: "easeIn" }}
      />
    </svg>
  );
}

function AnimatedNumber({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLSpanElement>(null);
  const shownRef = useRef(0);

  useEffect(() => {
    if (reduced) {
      if (ref.current) ref.current.textContent = String(value);
      shownRef.current = value;
      return;
    }
    const isFloat = !Number.isInteger(value);
    const anim = animate(shownRef.current, value, {
      duration: 0.45,
      ease: EASE_OUT,
      onUpdate: (v) => {
        shownRef.current = v;
        if (ref.current) {
          ref.current.textContent = isFloat ? v.toFixed(1) : String(Math.round(v));
        }
      },
    });
    return () => anim.stop();
  }, [value, reduced]);

  return <span ref={ref}>{value}</span>;
}

export function TaskCard({
  title,
  subtitle,
  icon,
  kpiValue,
  kpiUnit,
  badge,
  badgeTone = "orange",
  progress,
  subtasks,
  onToggleSubtask,
  collapsible = false,
  collapsed: controlledCollapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  headerAction,
  onClick,
  children,
  theme,
  className,
}: TaskCardProps) {
  const reduced = useReducedMotion();
  const uid = useId();
  const [internalCollapsed, setInternalCollapsed] = useState(defaultCollapsed);
  const isCollapsed = controlledCollapsed !== undefined ? controlledCollapsed : internalCollapsed;

  const rootRef = useRef<HTMLDivElement>(null);
  const treeRef = useRef<SVGSVGElement>(null);
  const [tree, setTree] = useState<{ trunk: string; branches: string[]; w: number } | null>(null);

  const toggleCollapsed = () => {
    const next = !isCollapsed;
    if (controlledCollapsed === undefined) setInternalCollapsed(next);
    onCollapsedChange?.(next);
  };

  const rows = subtasks?.length ?? 0;
  const layoutTree = useCallback(() => {
    const svg = treeRef.current;
    if (!svg || rows === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const k = Math.max(1, Math.round(dpr));
    const w = k / dpr;
    const o = svg.getBoundingClientRect();
    const crisp = (pos: number, origin: number) => (Math.round((origin + pos) * dpr - k / 2) + k / 2) / dpr - origin;
    const x = crisp(0.5, o.left);
    const ys = Array.from({ length: rows }, (_, i) => crisp(TREE.top + ROW.h * i + ROW.h / 2, o.top));
    const yl = ys[ys.length - 1] ?? 0;
    const r = TREE.radius;
    const next = {
      trunk: `M${x} 0V${yl - r}A${r} ${r} 0 0 0 ${x + r} ${yl}H${TREE.reach}`,
      branches: ys.slice(0, -1).map((y) => `M${x} ${y}H${TREE.reach}`),
      w,
    };
    setTree((prev) =>
      prev && prev.w === next.w && prev.trunk === next.trunk && prev.branches.join() === next.branches.join() ? prev : next,
    );
  }, [rows]);

  useLayoutEffect(() => {
    if (rows === 0 || isCollapsed) return;
    layoutTree();
    if (typeof ResizeObserver === "undefined") return;
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(layoutTree);
    });
    if (rootRef.current) ro.observe(rootRef.current);
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [layoutTree, rows, isCollapsed]);

  const pct = progress
    ? Math.max(0, Math.min(100, Math.round((progress.value / (progress.max || 100)) * 100)))
    : null;

  const hasBody = Boolean(progress || (subtasks && subtasks.length > 0) || children);

  return (
    <div
      ref={rootRef}
      className={["ptask", onClick ? "ptask--interactive" : "", className].filter(Boolean).join(" ")}
      data-theme={theme ?? undefined}
    >
      <motion.section
        className="ptask__card"
        aria-label={title}
        initial={reduced ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={reduced || !onClick ? undefined : { y: -2 }}
        transition={{ ...SOFT, opacity: { duration: 0.28, ease: EASE_OUT } }}
        onClick={onClick}
      >
        <header className="ptask__head">
          <div className="ptask__brand">
            {icon && <span className="ptask__logo" aria-hidden="true">{icon}</span>}
            <div className="ptask__titles">
              <h3 className="ptask__title">{title}</h3>
              {subtitle && <p className="ptask__subtitle">{subtitle}</p>}
            </div>
          </div>

          <div className="ptask__headRight">
            {badge && (
              <span className="ptask__pill" data-tone={badgeTone}>
                <span className="ptask__dot" aria-hidden="true" />
                <span>{badge}</span>
              </span>
            )}
            {headerAction}
            {collapsible && (
              <button
                type="button"
                className="ptask__icon"
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? `Mở rộng ${title}` : `Thu gọn ${title}`}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapsed();
                }}
              >
                <motion.span
                  className="ptask__chevWrap"
                  animate={{ rotate: isCollapsed ? -90 : 0 }}
                  transition={reduced ? { duration: 0 } : SPRING}
                >
                  <ChevronDown size={16} />
                </motion.span>
              </button>
            )}
          </div>
        </header>

        {kpiValue !== undefined && (
          <div className="ptask__kpiRow">
            <strong className="ptask__kpiValue">
              {typeof kpiValue === "number" ? <AnimatedNumber value={kpiValue} /> : kpiValue}
            </strong>
            {kpiUnit && <span className="ptask__kpiUnit">{kpiUnit}</span>}
          </div>
        )}

        <AnimatePresence initial={false}>
          {hasBody && !isCollapsed && (
            <motion.div
              key="body"
              className="ptask__body"
              initial={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
              transition={reduced ? { duration: 0 } : { ...SOFT, opacity: { duration: 0.2 } }}
            >
              {progress && pct !== null && (
                <div className="ptask__progressRow">
                  <div
                    className="ptask__progress"
                    role="progressbar"
                    aria-label={progress.label ?? title}
                    aria-valuemin={0}
                    aria-valuemax={progress.max ?? 100}
                    aria-valuenow={progress.value}
                  >
                    {progress.label && <span className="ptask__count">{progress.label}</span>}
                    <span className="ptask__track">
                      <motion.span
                        className="ptask__bar"
                        initial={reduced ? false : { width: "0%" }}
                        animate={{ width: `${pct}%` }}
                        transition={reduced ? { duration: 0 } : SOFT}
                      />
                    </span>
                    <span className="ptask__pct">{pct}%</span>
                  </div>
                </div>
              )}

              {subtasks && subtasks.length > 0 && (
                <ul className="ptask__tasks" aria-label="Subtasks">
                  <svg
                    ref={treeRef}
                    className="ptask__tree"
                    width={TREE.reach}
                    height={TREE.top + ROW.h * subtasks.length}
                    aria-hidden="true"
                  >
                    {tree && (
                      <>
                        <motion.path
                          className="ptask__line"
                          d={tree.trunk}
                          strokeWidth={tree.w}
                          initial={reduced ? false : { pathLength: 0 }}
                          animate={{ pathLength: 1 }}
                          transition={{ duration: 0.4, ease: EASE_OUT }}
                        />
                        {tree.branches.map((d, i) => (
                          <motion.path
                            key={i}
                            className="ptask__line"
                            d={d}
                            strokeWidth={tree.w}
                            initial={reduced ? false : { pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{ duration: 0.25, ease: EASE_OUT, delay: 0.1 + i * 0.05 }}
                          />
                        ))}
                      </>
                    )}
                  </svg>
                  {subtasks.map((t, i) => (
                    <li key={`${uid}-${i}`} className="ptask__task">
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={t.done}
                        className="ptask__row"
                        style={{ left: ROW.x, paddingLeft: ROW.pad }}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleSubtask?.(i);
                        }}
                      >
                        <CheckIcon done={t.done} reduced={reduced} />
                        <span className="ptask__label">{t.label}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              {children && <div className="ptask__children">{children}</div>}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>
    </div>
  );
}

export default TaskCard;
