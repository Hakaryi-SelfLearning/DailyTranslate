import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, type Transition } from "motion/react";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import "./calendar-card.css";

export interface CalendarDayInfo {
  day: number;
  dateStr: string;
  isToday: boolean;
  isStudied: boolean;
  isSelected: boolean;
}

export interface CalendarCardProps {
  defaultDate?: Date;
  value?: Date;
  onChange?: (date: Date) => void;
  viewYear?: number;
  viewMonth?: number;
  onMonthChange?: (year: number, month: number) => void;
  studiedDates?: string[] | Set<string>;
  todayStr?: string;
  weekdays?: string[];
  monthNames?: string[];
  shortMonthNames?: string[];
  interactive?: boolean;
  showProgress?: boolean;
  showMonthNav?: boolean;
  renderDayBadge?: (info: CalendarDayInfo) => ReactNode;
  onDayClick?: (info: CalendarDayInfo) => void;
  theme?: "light" | "dark";
  className?: string;
}

const DEFAULT_MONTHS = [
  "Tháng 1",
  "Tháng 2",
  "Tháng 3",
  "Tháng 4",
  "Tháng 5",
  "Tháng 6",
  "Tháng 7",
  "Tháng 8",
  "Tháng 9",
  "Tháng 10",
  "Tháng 11",
  "Tháng 12",
];
const DEFAULT_SHORT = ["Th1", "Th2", "Th3", "Th4", "Th5", "Th6", "Th7", "Th8", "Th9", "Th10", "Th11", "Th12"];
const DEFAULT_WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;
const SEGMENTS = 4;

const morph: Transition = { type: "spring", visualDuration: 0.42, bounce: 0.16 };
const fade = (delay = 0): Transition => ({ duration: 0.22, ease: [0.25, 0.1, 0.25, 1], delay });

const daysIn = (y: number, m: number) => new Date(y, m + 1, 0).getDate();
const leadOf = (y: number, m: number) => (new Date(y, m, 1).getDay() + 6) % 7;

type Ymd = { y: number; m: number; d: number };

const toYmd = (date: Date): Ymd => ({ y: date.getFullYear(), m: date.getMonth(), d: date.getDate() });
const sameDay = (a: Ymd, b: Ymd) => a.y === b.y && a.m === b.m && a.d === b.d;
const formatYmd = ({ y, m, d }: Ymd): string =>
  `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

function parseYmdString(str?: string): Ymd | null {
  if (!str) return null;
  const parts = str.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return { y: parts[0], m: parts[1] - 1, d: parts[2] };
}

function shift({ y, m, d }: Ymd, days: number): Ymd {
  const next = new Date(y, m, d + days);
  return { y: next.getFullYear(), m: next.getMonth(), d: next.getDate() };
}

function turnMonth({ y, m, d }: Ymd, by: number): Ymd {
  const first = new Date(y, m + by, 1);
  const ny = first.getFullYear();
  const nm = first.getMonth();
  return { y: ny, m: nm, d: Math.min(d, daysIn(ny, nm)) };
}

const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
};

function subscribeToday(onTick: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  const arm = () => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = setTimeout(() => {
      onTick();
      arm();
    }, midnight.getTime() - now.getTime() + 500);
  };
  arm();
  const wake = () => {
    if (document.visibilityState === "visible") onTick();
  };
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("focus", wake);
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", wake);
    window.removeEventListener("focus", wake);
  };
}

function useToday(): Ymd | null {
  const key = useSyncExternalStore(subscribeToday, todayKey, () => null);
  return useMemo(() => {
    if (!key) return null;
    const [y, m, d] = key.split("-").map(Number);
    return { y, m, d };
  }, [key]);
}

export function CalendarCard({
  defaultDate,
  value,
  onChange,
  viewYear,
  viewMonth,
  onMonthChange,
  studiedDates,
  todayStr,
  weekdays = DEFAULT_WEEKDAYS,
  monthNames = DEFAULT_MONTHS,
  shortMonthNames = DEFAULT_SHORT,
  interactive = true,
  showProgress = true,
  showMonthNav = true,
  renderDayBadge,
  onDayClick,
  theme,
  className,
}: CalendarCardProps) {
  const systemToday = useToday();
  const parsedToday = useMemo(() => parseYmdString(todayStr), [todayStr]);
  const today = parsedToday ?? systemToday;

  const opening = value ? toYmd(value) : defaultDate ? toYmd(defaultDate) : today;

  if (!opening) {
    return (
      <div className={["pcal", className].filter(Boolean).join(" ")} data-theme={theme ?? undefined} aria-hidden="true">
        <div className="pcal__ghost" />
      </div>
    );
  }

  return (
    <CalendarInner
      opening={opening}
      controlledValue={value ? toYmd(value) : undefined}
      today={today}
      viewYear={viewYear}
      viewMonth={viewMonth}
      onMonthChange={onMonthChange}
      studiedDates={studiedDates}
      weekdays={weekdays}
      monthNames={monthNames}
      shortMonthNames={shortMonthNames}
      interactive={interactive}
      showProgress={showProgress}
      showMonthNav={showMonthNav}
      renderDayBadge={renderDayBadge}
      onDayClick={onDayClick}
      theme={theme}
      className={className}
      onChange={onChange}
    />
  );
}

function CalendarInner({
  opening,
  controlledValue,
  today,
  viewYear,
  viewMonth,
  onMonthChange,
  studiedDates,
  weekdays,
  monthNames,
  shortMonthNames,
  interactive,
  showProgress,
  showMonthNav,
  renderDayBadge,
  onDayClick,
  theme,
  className,
  onChange,
}: {
  opening: Ymd;
  controlledValue?: Ymd;
  today: Ymd | null;
  viewYear?: number;
  viewMonth?: number;
  onMonthChange?: (year: number, month: number) => void;
  studiedDates?: string[] | Set<string>;
  weekdays: string[];
  monthNames: string[];
  shortMonthNames: string[];
  interactive: boolean;
  showProgress: boolean;
  showMonthNav: boolean;
  renderDayBadge?: (info: CalendarDayInfo) => ReactNode;
  onDayClick?: (info: CalendarDayInfo) => void;
  theme?: "light" | "dark";
  className?: string;
  onChange?: (date: Date) => void;
}) {
  const reduced = useReducedMotion();
  const group = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [internalDate, setInternalDate] = useState<Ymd>(opening);
  const activeDate = controlledValue ?? internalDate;

  const activeYear = viewYear ?? activeDate.y;
  const activeMonth = viewMonth ?? activeDate.m;

  const [dir, setDir] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [tears, setTears] = useState(0);
  const [picking, setPicking] = useState(false);
  const [pickYear, setPickYear] = useState(activeYear);
  const [yearDir, setYearDir] = useState(0);
  const [monthHover, setMonthHover] = useState<number | null>(null);

  const prevViewRef = useRef({ y: activeYear, m: activeMonth });
  useEffect(() => {
    const prev = prevViewRef.current;
    const delta = (activeYear - prev.y) * 12 + (activeMonth - prev.m);
    if (delta !== 0) {
      setDir(Math.sign(delta));
      setHover(null);
      prevViewRef.current = { y: activeYear, m: activeMonth };
    }
  }, [activeYear, activeMonth]);

  const studiedSet = useMemo(() => {
    if (!studiedDates) return new Set<string>();
    return studiedDates instanceof Set ? studiedDates : new Set(studiedDates);
  }, [studiedDates]);

  const commit = useCallback(
    (next: Ymd) => {
      const monthDelta = (next.y - activeYear) * 12 + (next.m - activeMonth);
      if (monthDelta !== 0) {
        setDir(Math.sign(monthDelta));
        setHover(null);
        onMonthChange?.(next.y, next.m);
      }
      if (!controlledValue) {
        setInternalDate(next);
      }
      onChange?.(new Date(next.y, next.m, next.d));
    },
    [activeYear, activeMonth, controlledValue, onChange, onMonthChange],
  );

  const lastToday = useRef(today);
  useEffect(() => {
    const was = lastToday.current;
    lastToday.current = today;
    if (!controlledValue && was && today && !sameDay(was, today) && sameDay(internalDate, was)) {
      commit(today);
    }
  }, [today, internalDate, controlledValue, commit]);

  const tearOff = (by: number) => {
    setTears((n) => n + 1);
    setPicking(false);
    const next = turnMonth({ y: activeYear, m: activeMonth, d: activeDate.d }, by);
    if (viewYear !== undefined || viewMonth !== undefined) {
      setDir(Math.sign(by));
      setHover(null);
      onMonthChange?.(next.y, next.m);
    } else {
      commit(next);
    }
  };

  const openPicker = () => {
    setPickYear(activeYear);
    setYearDir(0);
    setMonthHover(null);
    setPicking((on) => !on);
  };

  const stepYear = (by: number) => {
    setYearDir(by);
    setPickYear((y) => Math.min(MAX_YEAR, Math.max(MIN_YEAR, y + by)));
  };

  const pickMonth = (m: number) => {
    const next = { y: pickYear, m, d: Math.min(activeDate.d, daysIn(pickYear, m)) };
    if (viewYear !== undefined || viewMonth !== undefined) {
      const delta = (pickYear - activeYear) * 12 + (m - activeMonth);
      if (delta !== 0) setDir(Math.sign(delta));
      onMonthChange?.(pickYear, m);
    } else {
      commit(next);
    }
    setPicking(false);
  };

  const onPickerKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      setPicking(false);
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      stepYear(e.key === "PageUp" ? -1 : 1);
    }
  };

  const total = daysIn(activeYear, activeMonth);
  const lead = leadOf(activeYear, activeMonth);
  const cells = useMemo(
    () => Array.from({ length: lead + total }, (_, i) => (i < lead ? null : i - lead + 1)),
    [lead, total],
  );

  const studiedInMonth = useMemo(() => {
    let count = 0;
    for (let d = 1; d <= total; d++) {
      if (studiedSet.has(formatYmd({ y: activeYear, m: activeMonth, d }))) count++;
    }
    return count;
  }, [studiedSet, activeYear, activeMonth, total]);

  const fill = studiedDates ? studiedInMonth / total : activeDate.d / total;

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const base: Ymd = { y: activeYear, m: activeMonth, d: Math.min(activeDate.d, total) };
    const moves: Record<string, () => Ymd> = {
      ArrowLeft: () => shift(base, -1),
      ArrowRight: () => shift(base, 1),
      ArrowUp: () => shift(base, -7),
      ArrowDown: () => shift(base, 7),
      PageUp: () => turnMonth(base, -1),
      PageDown: () => turnMonth(base, 1),
      Home: () => ({ ...base, d: 1 }),
      End: () => ({ ...base, d: total }),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    if (e.key === "PageUp" || e.key === "PageDown") setTears((n) => n + 1);
    commit(move());
  };

  const monthKey = `${activeYear}-${activeMonth}`;
  const headerDay =
    today && today.y === activeYear && today.m === activeMonth && !interactive
      ? today.d
      : Math.min(activeDate.d, total);
  const dayText = String(headerDay);
  const label = `${monthNames[activeMonth]} ${headerDay}, ${activeYear}`;

  return (
    <div className={["pcal", className].filter(Boolean).join(" ")} data-theme={theme ?? undefined}>
      <LayoutGroup id={`pcal-${group}`}>
        <motion.div
          className="pcal__shell"
          initial={reduced ? false : { opacity: 0, y: 12, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...morph, opacity: fade() }}
        >
          <div className="pcal__card">
            <header className="pcal__head">
              <div className="pcal__title" aria-live="polite" aria-label={label}>
                <span className="pcal__day" aria-hidden="true">
                  <Odometer value={dayText} />
                </span>
                <button
                  type="button"
                  className="pcal__monthBtn"
                  aria-expanded={picking}
                  aria-label={picking ? "Đóng chọn tháng và năm" : `Chọn tháng hoặc năm — ${monthNames[activeMonth]} ${activeYear}`}
                  onClick={openPicker}
                >
                  <span className="pcal__month" aria-hidden="true">
                    <AnimatePresence initial={false} mode="popLayout" custom={dir}>
                      <motion.span
                        key={monthKey}
                        className="pcal__monthName"
                        custom={dir}
                        variants={{
                          enter: (d: number) => ({ opacity: 0, x: d * 14, filter: "blur(4px)" }),
                          center: { opacity: 1, x: 0, filter: "blur(0px)" },
                          exit: (d: number) => ({ opacity: 0, x: d * -14, filter: "blur(4px)" }),
                        }}
                        initial="enter"
                        animate="center"
                        exit="exit"
                        transition={{ ...morph, opacity: fade(), filter: fade() }}
                      >
                        {monthNames[activeMonth]}
                      </motion.span>
                    </AnimatePresence>
                  </span>
                  <span className="pcal__year" aria-hidden="true">
                    <Odometer value={String(activeYear)} />
                  </span>
                  <motion.span
                    className="pcal__chevron"
                    aria-hidden="true"
                    animate={{ rotate: picking ? 180 : 0 }}
                    transition={morph}
                  >
                    <ChevronDown size={13} strokeWidth={2} />
                  </motion.span>
                </button>
              </div>

              <div className="pcal__headRight">
                {showMonthNav && (
                  <div className="pcal__navBtns">
                    <button
                      type="button"
                      className="pcal__navBtn"
                      aria-label="Tháng trước"
                      onClick={() => tearOff(-1)}
                    >
                      <ChevronLeft size={15} />
                    </button>
                    <button
                      type="button"
                      className="pcal__navBtn"
                      aria-label="Tháng sau"
                      onClick={() => tearOff(1)}
                    >
                      <ChevronRight size={15} />
                    </button>
                  </div>
                )}
                <CalendarIcon tears={tears} day={headerDay} onTear={() => tearOff(1)} onBack={() => tearOff(-1)} />
              </div>
            </header>

            {showProgress && (
              <div className="pcal__progress" aria-hidden="true">
                {Array.from({ length: SEGMENTS }, (_, i) => {
                  const part = Math.max(0, Math.min(1, fill * SEGMENTS - i));
                  return (
                    <span key={i} className="pcal__seg">
                      <motion.span
                        className="pcal__segFill"
                        initial={reduced ? false : { scaleX: 0 }}
                        animate={{ scaleX: part }}
                        transition={{ ...morph, delay: reduced ? 0 : 0.05 + i * 0.04 }}
                      />
                    </span>
                  );
                })}
              </div>
            )}

            <div className="pcal__body">
              <AnimatePresence initial={false} mode="popLayout">
                {picking ? (
                  <motion.div
                    key="picker"
                    className="pcal__picker"
                    initial={{ opacity: 0, scale: 0.96, filter: "blur(6px)" }}
                    animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, scale: 0.96, filter: "blur(6px)" }}
                    transition={{ ...morph, opacity: fade(), filter: fade() }}
                    onKeyDown={onPickerKey}
                  >
                    <div className="pcal__yearRow">
                      <motion.button
                        type="button"
                        className="pcal__step"
                        aria-label="Năm trước"
                        disabled={pickYear <= MIN_YEAR}
                        onClick={() => stepYear(-1)}
                        whileTap={reduced ? undefined : { scale: 0.86, x: -2 }}
                        transition={morph}
                      >
                        <ChevronLeft size={14} />
                      </motion.button>
                      <span className="pcal__yearBig" aria-live="polite" aria-label={`Năm ${pickYear}`}>
                        <Odometer value={String(pickYear)} dir={yearDir} />
                      </span>
                      <motion.button
                        type="button"
                        className="pcal__step"
                        aria-label="Năm sau"
                        disabled={pickYear >= MAX_YEAR}
                        onClick={() => stepYear(1)}
                        whileTap={reduced ? undefined : { scale: 0.86, x: 2 }}
                        transition={morph}
                      >
                        <ChevronRight size={14} />
                      </motion.button>
                    </div>

                    <div
                      className="pcal__months"
                      role="grid"
                      aria-label={`Các tháng năm ${pickYear}`}
                      onPointerLeave={() => setMonthHover(null)}
                    >
                      {shortMonthNames.map((name, m) => {
                        const on = pickYear === activeYear && m === activeMonth;
                        const now = today !== null && pickYear === today.y && m === today.m;
                        return (
                          <motion.button
                            key={name}
                            type="button"
                            role="gridcell"
                            aria-selected={on}
                            aria-label={`${monthNames[m]} ${pickYear}`}
                            className="pcal__monthCell"
                            data-selected={on || undefined}
                            data-today={now || undefined}
                            onPointerEnter={(e) => e.pointerType === "mouse" && setMonthHover(m)}
                            onClick={() => pickMonth(m)}
                            whileTap={reduced ? undefined : { scale: 0.92 }}
                            initial={reduced ? false : { opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              ...morph,
                              opacity: { ...fade(), delay: reduced ? 0 : 0.04 + Math.floor(m / 3) * 0.035 },
                              y: { ...morph, delay: reduced ? 0 : 0.04 + Math.floor(m / 3) * 0.035 },
                            }}
                          >
                            {monthHover === m && !on && (
                              <motion.span layoutId={`pcal-mhover-${group}`} className="pcal__mHover" transition={morph} />
                            )}
                            {on && <motion.span layoutId={`pcal-mselected-${group}`} className="pcal__mSelected" transition={morph} />}
                            <span className="pcal__num">{name}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="days"
                    className="pcal__days"
                    initial={{ opacity: 0, scale: 0.97, filter: "blur(6px)" }}
                    animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
                    exit={{ opacity: 0, scale: 0.97, filter: "blur(6px)" }}
                    transition={{ ...morph, opacity: fade(), filter: fade() }}
                  >
                    <div className="pcal__week" aria-hidden="true">
                      {weekdays.map((d, i) => (
                        <span key={i}>{d}</span>
                      ))}
                    </div>

                    <div
                      className="pcal__gridWrap"
                      role="grid"
                      aria-label={`${monthNames[activeMonth]} ${activeYear}`}
                      tabIndex={interactive ? 0 : -1}
                      onKeyDown={onKeyDown}
                      onPointerLeave={() => setHover(null)}
                    >
                      <AnimatePresence initial={false} mode="popLayout" custom={dir}>
                        <motion.div
                          key={monthKey}
                          className="pcal__grid"
                          role="rowgroup"
                          custom={dir}
                          variants={{
                            enter: (d: number) => ({ opacity: 0, x: d * 28, filter: "blur(6px)" }),
                            center: { opacity: 1, x: 0, filter: "blur(0px)" },
                            exit: (d: number) => ({ opacity: 0, x: d * -28, filter: "blur(6px)" }),
                          }}
                          initial={reduced ? false : "enter"}
                          animate="center"
                          exit="exit"
                          transition={{ ...morph, opacity: fade(), filter: fade() }}
                        >
                          {cells.map((day, i) => {
                            if (day === null) {
                              return <span key={`b${i}`} className="pcal__cell" aria-hidden="true" />;
                            }
                            const dateStr = formatYmd({ y: activeYear, m: activeMonth, d: day });
                            const isToday = today !== null && today.y === activeYear && today.m === activeMonth && today.d === day;
                            const isStudied = studiedSet.has(dateStr);
                            const isSelected = interactive && activeDate.y === activeYear && activeDate.m === activeMonth && activeDate.d === day;
                            const info: CalendarDayInfo = { day, dateStr, isToday, isStudied, isSelected };

                            const badge = renderDayBadge ? (
                              renderDayBadge(info)
                            ) : isStudied ? (
                              <span className="pcal__studiedBadge" aria-hidden="true">
                                <Check size={9} strokeWidth={3} />
                              </span>
                            ) : null;

                            if (!interactive && !onDayClick) {
                              return (
                                <div
                                  key={day}
                                  role="gridcell"
                                  aria-label={`${dateStr}${isStudied ? " - Đã học" : ""}${isToday ? " - Hôm nay" : ""}`}
                                  aria-current={isToday ? "date" : undefined}
                                  className="pcal__cell pcal__date pcal__date--static"
                                  data-today={isToday || undefined}
                                  data-studied={isStudied || undefined}
                                  title={isStudied ? `${dateStr}: Đã học!` : dateStr}
                                >
                                  <span className="pcal__num">{day}</span>
                                  {badge}
                                </div>
                              );
                            }

                            return (
                              <motion.button
                                key={day}
                                type="button"
                                role="gridcell"
                                tabIndex={-1}
                                aria-selected={isSelected}
                                aria-label={`${dateStr}${isStudied ? " - Đã học" : ""}${isToday ? " - Hôm nay" : ""}`}
                                aria-current={isToday ? "date" : undefined}
                                className="pcal__cell pcal__date"
                                data-selected={isSelected || undefined}
                                data-today={isToday || undefined}
                                data-studied={isStudied || undefined}
                                onPointerEnter={(e) => e.pointerType === "mouse" && setHover(day)}
                                onClick={() => {
                                  if (interactive) commit({ y: activeYear, m: activeMonth, d: day });
                                  onDayClick?.(info);
                                }}
                                whileTap={reduced ? undefined : { scale: 0.9 }}
                                initial={reduced || dir !== 0 ? false : { opacity: 0, y: 6 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{
                                  ...morph,
                                  opacity: { ...fade(), delay: dir !== 0 || reduced ? 0 : 0.1 + Math.floor(i / 7) * 0.04 },
                                  y: { ...morph, delay: dir !== 0 || reduced ? 0 : 0.1 + Math.floor(i / 7) * 0.04 },
                                }}
                              >
                                {hover === day && !isSelected && (
                                  <motion.span layoutId={`pcal-hover-${group}`} className="pcal__hover" transition={morph} />
                                )}
                                {isSelected && (
                                  <motion.span layoutId={`pcal-selected-${group}`} className="pcal__selected" transition={morph} />
                                )}
                                <span className="pcal__num">{day}</span>
                                {badge}
                              </motion.button>
                            );
                          })}
                        </motion.div>
                      </AnimatePresence>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </motion.div>
      </LayoutGroup>
    </div>
  );
}

function Odometer({ value, dir = 1 }: { value: string; dir?: number }) {
  const up = dir >= 0;
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {value.split("").map((c, i) => (
        <motion.span
          key={`${value.length - i}:${c}`}
          className="pcal__digit"
          layout="position"
          initial={{ y: up ? "70%" : "-70%", opacity: 0, filter: "blur(3px)" }}
          animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
          exit={{ y: up ? "-70%" : "70%", opacity: 0, filter: "blur(3px)" }}
          transition={{ ...morph, opacity: fade(), filter: fade() }}
        >
          {c}
        </motion.span>
      ))}
    </AnimatePresence>
  );
}

function CalendarIcon({
  tears,
  day,
  onTear,
  onBack,
}: {
  tears: number;
  day: number;
  onTear: () => void;
  onBack: () => void;
}) {
  const reduced = useReducedMotion();
  const marked = (day - 1) % 21;
  return (
    <motion.button
      type="button"
      className="pcal__icon"
      aria-label="Tháng sau"
      title="Tháng sau (chuột phải để lùi tháng)"
      onClick={onTear}
      onContextMenu={(e) => {
        e.preventDefault();
        onBack();
      }}
      whileHover={reduced ? undefined : { y: -1.5, rotate: -2 }}
      whileTap={reduced ? undefined : { scale: 0.92 }}
      transition={morph}
    >
      <span className="pcal__iconTop" />
      <AnimatePresence>
        {tears > 0 && !reduced && (
          <motion.span
            key={tears}
            className="pcal__leaf"
            initial={{ rotateX: 0, opacity: 1, y: 0 }}
            animate={{ rotateX: 75, opacity: 0, y: -10 }}
            transition={{ duration: 0.45, ease: [0.4, 0, 0.2, 1] }}
          />
        )}
      </AnimatePresence>
      <span className="pcal__dots">
        {Array.from({ length: 21 }, (_, i) => (
          <motion.span
            key={`${i}-${tears}`}
            className="pcal__dot"
            data-on={i === marked || undefined}
            initial={tears > 0 && !reduced ? { scale: 0.3, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ ...morph, delay: tears > 0 ? 0.12 + (i % 7) * 0.018 + Math.floor(i / 7) * 0.03 : 0 }}
          />
        ))}
      </span>
    </motion.button>
  );
}

export default CalendarCard;
