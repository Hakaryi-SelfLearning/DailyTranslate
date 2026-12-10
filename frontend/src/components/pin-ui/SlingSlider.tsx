import { useEffect, useMemo, useRef } from "react";
import "./sling-slider.css";

const N = 41;
const PITCH = 8;
const BAR_W = 2.5;
const BAR_H = 34;
const DIM_W = 1;
const DIM_H = 22;
const BALL = 10;
const BALL_GAP = 6;
const STAGE_H = 66;
const TRACK = (N - 1) * PITCH;
const REST_Y = -(BAR_H / 2 + BALL_GAP + BALL / 2);

const STEP = 1 / 240;
const WAKE_K = 320;
const WAKE_C = 12;
const BASE_K = 520;
const BASE_C = 26;
const FOLLOW_K = 1100;
const FOLLOW_C = 62;
const LEAN_K = 260;
const LEAN_C = 11;
const LEAN_MAX = 28;
const RIDE_K = 900;
const RIDE_C = 40;

const GRAB_R = 20;
const FINGER_R = 24;
const PULL_MAX = 80;
const PULL_MIN = 8;
const POWER = 4.2;
const GRAVITY = 5200;
const LIFT = 36;
const LIFT_PER_PX = 0.24;
const LIFT_PER_DOWN = 0.8;
const BOUNCE = 0.36;
const CEIL = 115;
const HOP_MIN = 140;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const headOf = (x: number) => Math.floor(x / PITCH + 1e-6);

function countDecimals(num: number): number {
  if (!Number.isFinite(num)) return 0;
  const str = String(num);
  const idx = str.indexOf(".");
  return idx === -1 ? 0 : str.length - idx - 1;
}

function snapValue(raw: number, min: number, max: number, step: number): number {
  const safeStep = step > 0 ? step : 1;
  const clamped = clamp(raw, min, max);
  const steps = Math.round((clamped - min) / safeStep);
  const decimals = countDecimals(safeStep);
  const next = min + steps * safeStep;
  return Number(clamp(next, min, max).toFixed(decimals));
}

function aimAt(x: number, pullX: number, pullY: number) {
  const value = clamp(x - pullX * POWER, 0, TRACK);
  const land = headOf(value) * PITCH;
  const lift = LIFT + Math.abs(land - x) * LIFT_PER_PX + Math.max(0, pullY) * LIFT_PER_DOWN;
  return { value, land, lift };
}

function solve(fx: number, fy: number, tx: number, lift: number) {
  const apex = Math.max(Math.min(fy, REST_Y) - lift, -CEIL);
  const vy = -Math.sqrt(2 * GRAVITY * (fy - apex));
  const up = -vy / GRAVITY;
  const down = Math.sqrt((2 * (REST_Y - apex)) / GRAVITY);
  return { vx: (tx - fx) / (up + down), vy, time: up + down };
}

export interface SlingSliderProps {
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  label?: string;
  ariaLabel?: string;
  hint?: boolean;
  compact?: boolean;
  theme?: "light" | "dark";
  className?: string;
}

export function SlingSlider({
  min,
  max,
  step = 1,
  value,
  onChange,
  formatValue,
  label,
  ariaLabel,
  hint = false,
  compact = true,
  theme,
  className,
}: SlingSliderProps) {
  const stage = useRef<HTMLDivElement | null>(null);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const ball = useRef<HTMLSpanElement | null>(null);
  const ghost = useRef<HTMLSpanElement | null>(null);
  const arc = useRef<SVGPathElement | null>(null);
  const band = useRef<SVGPathElement | null>(null);
  const trail = useRef<SVGPathElement | null>(null);
  const reading = useRef<HTMLSpanElement | null>(null);
  const fitRef = useRef<HTMLDivElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  const changed = useRef(onChange);
  const formatRef = useRef(formatValue);
  const rangeRef = useRef({ min, max, step });
  useEffect(() => {
    changed.current = onChange;
    formatRef.current = formatValue;
    rangeRef.current = { min, max, step };
  }, [onChange, formatValue, min, max, step]);

  const toTrackX = (val: number, lo = min, hi = max) => {
    const span = hi - lo || 1;
    return clamp((val - lo) / span, 0, 1) * TRACK;
  };

  const toDomainVal = (x: number) => {
    const { min: lo, max: hi, step: st } = rangeRef.current;
    const ratio = clamp(x / TRACK, 0, 1);
    return snapValue(lo + ratio * (hi - lo), lo, hi, st);
  };

  const formatReading = (val: number) => {
    if (formatRef.current) return formatRef.current(val);
    return String(val);
  };

  const startX = useMemo(() => toTrackX(value, min, max), [value, min, max]);
  const lit0 = headOf(startX) + 1;

  const s = useRef({
    mode: "idle" as "idle" | "drag" | "aim" | "flight" | "hop",
    raf: 0,
    acc: 0,
    last: 0,
    reduced: false,
    pointer: -1,

    x: startX,
    vx: 0,
    target: startX,

    h: new Float32Array(N),
    hv: new Float32Array(N),
    b: Float32Array.from({ length: N }, (_, i) => (i < lit0 ? 1 : 0)),
    bv: new Float32Array(N),
    lit: lit0,
    instant: false,

    lean: 0,
    leanV: 0,

    bx: (lit0 - 1) * PITCH,
    by: REST_Y,
    bvx: 0,
    bvy: 0,

    grabX: 0,
    grabY: 0,
    pullX: 0,
    pullY: 0,
    aim: { value: startX, land: 0, lift: 0 },
    aimAlpha: 0,

    fromX: 0,
    flyFrom: 0,
    landX: 0,
    landValue: 0,
    trail: [] as number[],

    value: snapValue(value, min, max, step),
  });

  const tip = (extra: number) => {
    const p = s.current;
    const head = (p.lit - 1) * PITCH;
    const r = (p.lean * Math.PI) / 180;
    const half = (BAR_H / 2) * (1 + p.h[p.lit - 1]) + extra;
    return { x: head + Math.sin(r) * half, y: -Math.cos(r) * half };
  };

  const impact = (x: number, vy: number) => {
    const p = s.current;
    if (p.reduced) return;
    const c = x / PITCH;
    const force = clamp(vy / 260, 0, 6);
    for (let i = Math.max(0, Math.floor(c - 7)); i <= Math.min(N - 1, Math.ceil(c + 7)); i++) {
      p.hv[i] -= force * Math.exp(-Math.abs(i - c) / 2.4);
    }
  };

  const stepPhysics = (dt: number) => {
    const p = s.current;

    if (p.mode === "drag" || p.mode === "idle") {
      p.vx += (FOLLOW_K * (p.target - p.x) - FOLLOW_C * p.vx) * dt;
      p.x += p.vx * dt;
    } else if (p.mode === "flight") {
      p.bvy += GRAVITY * dt;
      p.bx += p.bvx * dt;
      p.by += p.bvy * dt;
      const span = p.landX - p.flyFrom;
      const t = span === 0 ? 1 : clamp((p.bx - p.flyFrom) / span, 0, 1);
      p.x = lerp(p.fromX, p.landValue, t);
      p.vx = p.bvx;
      if (p.by >= REST_Y && p.bvy > 0) {
        p.bx = p.landX;
        p.by = REST_Y;
        p.x = p.target = p.landValue;
        impact(p.bx, p.bvy);
        p.bvx = 0;
        p.bvy = -p.bvy * BOUNCE;
        p.mode = Math.abs(p.bvy) < HOP_MIN ? "idle" : "hop";
      }
    } else if (p.mode === "hop") {
      p.bvy += GRAVITY * dt;
      p.by += p.bvy * dt;
      p.vx = 0;
      if (p.by >= REST_Y && p.bvy > 0) {
        p.by = REST_Y;
        impact(p.bx, p.bvy * 0.6);
        p.bvy = -p.bvy * BOUNCE;
        if (Math.abs(p.bvy) < HOP_MIN) {
          p.bvy = 0;
          p.mode = "idle";
        }
      }
    }
    p.x = clamp(p.x, 0, TRACK);

    const lit = headOf(p.x) + 1;
    if (lit !== p.lit) {
      const lo = Math.min(lit, p.lit);
      const hi = Math.max(lit, p.lit);
      const push = p.instant || p.reduced ? 0 : (1 - Math.exp(-Math.abs(p.vx) / 900)) * 5;
      for (let i = lo - 1; i < hi; i++) {
        if (i < 0 || i >= N) continue;
        p.hv[i] += push;
        if (p.instant) {
          p.b[i] = i < lit ? 1 : 0;
          p.bv[i] = 0;
        }
      }
      p.lit = lit;
    }

    let energy = 0;
    for (let i = 0; i < N; i++) {
      const to = i < p.lit ? 1 : 0;
      p.bv[i] += (BASE_K * (to - p.b[i]) - BASE_C * p.bv[i]) * dt;
      p.b[i] += p.bv[i] * dt;
      p.hv[i] += (-WAKE_K * p.h[i] - WAKE_C * p.hv[i]) * dt;
      p.h[i] += p.hv[i] * dt;
      energy +=
        Math.abs(p.h[i]) +
        Math.abs(p.hv[i]) * 0.02 +
        Math.abs(to - p.b[i]) +
        Math.abs(p.bv[i]) * 0.02;
    }

    let leanTo = 0;
    if (!p.reduced) {
      if (p.mode === "aim") leanTo = clamp(p.pullX * 0.32, -LEAN_MAX, LEAN_MAX);
      else if (p.mode === "drag" || p.mode === "idle") leanTo = clamp(p.vx * 0.012, -16, 16);
    }
    p.leanV += (LEAN_K * (leanTo - p.lean) - LEAN_C * p.leanV) * dt;
    p.lean += p.leanV * dt;

    if (p.mode === "idle" || p.mode === "drag" || p.mode === "aim") {
      const seat = tip(BALL_GAP + BALL / 2);
      const tx = p.mode === "aim" ? seat.x + p.pullX : seat.x;
      const ty = p.mode === "aim" ? seat.y + p.pullY : seat.y;
      p.bvx += (RIDE_K * (tx - p.bx) - RIDE_C * p.bvx) * dt;
      p.bvy += (RIDE_K * (ty - p.by) - RIDE_C * p.bvy) * dt;
      p.bx += p.bvx * dt;
      p.by += p.bvy * dt;
    }

    return (
      energy +
      Math.abs(p.target - p.x) +
      Math.abs(p.vx) * 0.01 +
      Math.abs(p.lean) * 0.1 +
      Math.abs(p.leanV) * 0.01 +
      Math.abs(p.bvx) * 0.01 +
      Math.abs(p.bvy) * 0.01
    );
  };

  const paint = () => {
    const p = s.current;
    for (let i = 0; i < N; i++) {
      const el = bars.current[i];
      if (!el) continue;
      const b = p.b[i];
      const sy = Math.max(0.05, lerp(DIM_H / BAR_H, 1, b) + p.h[i]);
      const sx = lerp(DIM_W / BAR_W, 1, clamp(b, 0, 1.4));
      const rot = i === p.lit - 1 ? p.lean : 0;
      el.style.transform = `translateX(${i * PITCH}px) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      el.style.opacity = lerp(0.45, 1, clamp(b, 0, 1)).toFixed(3);
    }

    if (ball.current) {
      ball.current.style.transform = `translate(${(p.bx - BALL / 2).toFixed(2)}px, ${(p.by - BALL / 2).toFixed(2)}px)`;
    }

    const aiming = p.mode === "aim" && Math.hypot(p.pullX, p.pullY) >= PULL_MIN && Math.abs(p.pullX) >= 2;
    p.aimAlpha += ((aiming ? 1 : 0) - p.aimAlpha) * (aiming ? 0.35 : 0.2);
    if (aiming) {
      const { land, lift } = p.aim;
      const { vx, vy, time } = solve(p.bx, p.by, land, lift);
      let d = "";
      for (let k = 0; k <= 36; k++) {
        const t = (time * k) / 36;
        const x = p.bx + vx * t;
        const y = p.by + vy * t + 0.5 * GRAVITY * t * t;
        d += `${k ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      arc.current?.setAttribute("d", d);
      if (ghost.current) {
        ghost.current.style.transform = `translate(${(land - BALL / 2).toFixed(2)}px, ${(REST_Y - BALL / 2).toFixed(2)}px)`;
      }
    }
    const a = p.aimAlpha.toFixed(3);
    if (arc.current) arc.current.style.opacity = (p.aimAlpha * 0.75).toFixed(3);
    if (ghost.current) ghost.current.style.opacity = a;

    if (band.current) {
      if (p.mode === "aim") {
        const t = tip(0);
        band.current.setAttribute("d", `M${t.x.toFixed(1)} ${t.y.toFixed(1)}L${p.bx.toFixed(1)} ${p.by.toFixed(1)}`);
        band.current.style.opacity = "0.55";
      } else {
        band.current.style.opacity = "0";
      }
    }

    if (trail.current) {
      const t = p.trail;
      if (p.mode === "flight") t.push(p.bx, p.by);
      else if (t.length) t.splice(0, 6);
      let d = "";
      for (let k = 0; k < t.length; k += 2) d += `${k ? "L" : "M"}${t[k].toFixed(1)} ${t[k + 1].toFixed(1)}`;
      trail.current.setAttribute("d", d);
    }

    const shownVal = p.mode === "aim" && aiming ? toDomainVal(p.aim.value) : toDomainVal(p.x);
    const shownText = formatReading(shownVal);
    if (reading.current) {
      if (reading.current.textContent !== shownText) reading.current.textContent = shownText;
      reading.current.toggleAttribute("data-aim", p.mode === "aim" && aiming);
    }

    const val = toDomainVal(p.x);
    if (val !== p.value) {
      p.value = val;
      stage.current?.setAttribute("aria-valuenow", String(val));
      stage.current?.setAttribute("aria-valuetext", formatReading(val));
      changed.current(val);
    }
  };

  const wake = () => {
    const p = s.current;
    if (p.raf) return;
    p.last = performance.now();
    p.acc = 0;
    const frame = (now: number) => {
      p.acc += Math.min(0.05, (now - p.last) / 1000);
      p.last = now;
      let e = 0;
      while (p.acc >= STEP) {
        e = stepPhysics(STEP);
        p.acc -= STEP;
      }
      p.instant = false;
      paint();
      const busy = p.mode !== "idle" || e > 0.004 || p.aimAlpha > 0.01 || p.trail.length > 0;
      p.raf = busy ? requestAnimationFrame(frame) : 0;
    };
    p.raf = requestAnimationFrame(frame);
  };

  useEffect(() => {
    const p = s.current;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      p.reduced = mq.matches;
    };
    sync();
    mq.addEventListener("change", sync);
    paint();
    return () => {
      mq.removeEventListener("change", sync);
      cancelAnimationFrame(p.raf);
      p.raf = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync controlled value changes from outside
  useEffect(() => {
    const p = s.current;
    const snapped = snapValue(value, min, max, step);
    if (p.mode !== "idle") return;
    if (snapped === p.value) {
      if (reading.current) reading.current.textContent = formatReading(snapped);
      return;
    }
    p.value = snapped;
    p.target = toTrackX(snapped, min, max);
    if (p.reduced) {
      p.x = p.target;
      p.instant = true;
    }
    stage.current?.setAttribute("aria-valuenow", String(snapped));
    stage.current?.setAttribute("aria-valuetext", formatReading(snapped));
    wake();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, min, max, step, formatValue]);

  useEffect(() => {
    const fit = fitRef.current;
    const body = bodyRef.current;
    if (!fit || !body) return;
    const measure = () => {
      const natural = body.offsetWidth;
      const room = fit.parentElement?.clientWidth ?? fit.clientWidth;
      const scale = natural > 0 && room > 0 ? Math.min(1, room / natural) : 1;
      fit.style.setProperty("--psling-scale", String(scale));
      fit.style.width = `${natural * scale}px`;
      fit.style.height = `${body.offsetHeight * scale}px`;
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    if (fit.parentElement) watch.observe(fit.parentElement);
    watch.observe(body);
    return () => watch.disconnect();
  }, []);

  const local = (clientX: number, clientY: number) => {
    const r = stage.current!.getBoundingClientRect();
    const k = r.width / (TRACK + BAR_W) || 1;
    return {
      x: (clientX - r.left) / k - BAR_W / 2,
      y: (clientY - r.top) / k - STAGE_H / 2,
    };
  };

  const onBall = (x: number, y: number, pointerType = "mouse") => {
    const p = s.current;
    const r = stage.current?.getBoundingClientRect();
    const k = r ? r.width / (TRACK + BAR_W) || 1 : 1;
    const reach = pointerType === "mouse" ? GRAB_R : Math.max(GRAB_R, FINGER_R / k);
    return p.mode === "idle" && Math.hypot(x - p.bx, y - p.by) <= reach;
  };

  const release = () => {
    const p = s.current;
    if (p.mode === "aim") {
      const pulled = Math.hypot(p.pullX, p.pullY) >= PULL_MIN && Math.abs(p.pullX) >= 2;
      if (!pulled) {
        p.mode = "idle";
      } else if (p.reduced) {
        p.mode = "idle";
        p.x = p.target = p.aim.value;
        p.vx = 0;
        p.instant = true;
      } else {
        const { vx, vy } = solve(p.bx, p.by, p.aim.land, p.aim.lift);
        p.bvx = vx;
        p.bvy = vy;
        p.fromX = p.x;
        p.flyFrom = p.bx;
        p.landX = p.aim.land;
        p.landValue = p.aim.value;
        p.target = p.aim.value;
        p.trail.length = 0;
        p.mode = "flight";
      }
    } else if (p.mode === "drag") {
      p.mode = "idle";
    }
    p.pullX = p.pullY = 0;
    if (stage.current) stage.current.style.cursor = "";
    wake();
  };

  const initialLabel = formatValue ? formatValue(value) : String(value);

  return (
    <div
      className={["psling", compact ? "psling--compact" : "", className].filter(Boolean).join(" ")}
      data-theme={theme ?? undefined}
    >
      {label && <span className="psling__label">{label}</span>}
      <div ref={fitRef} className="psling__fit">
        <div ref={bodyRef} className="psling__body">
          <div
            ref={stage}
            className="psling__stage"
            role="slider"
            tabIndex={0}
            aria-label={ariaLabel ?? label ?? "Slider"}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            aria-valuetext={initialLabel}
            style={{ width: TRACK + BAR_W, height: STAGE_H }}
            onPointerDown={(e) => {
              const p = s.current;
              if (p.pointer !== -1 || e.button !== 0) return;
              p.pointer = e.pointerId;
              try {
                e.currentTarget.setPointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              const { x, y } = local(e.clientX, e.clientY);
              p.trail.length = 0;
              if (onBall(x, y, e.pointerType)) {
                p.mode = "aim";
                p.grabX = x;
                p.grabY = y;
                p.pullX = p.pullY = 0;
                p.aim = aimAt(p.x, 0, 0);
                e.currentTarget.style.cursor = "grabbing";
              } else {
                p.mode = "drag";
                p.target = clamp(x, 0, TRACK);
              }
              wake();
            }}
            onPointerMove={(e) => {
              const p = s.current;
              const { x, y } = local(e.clientX, e.clientY);
              if (e.pointerId !== p.pointer) {
                if (p.pointer === -1) e.currentTarget.style.cursor = onBall(x, y) ? "grab" : "";
                return;
              }
              if (p.mode === "aim") {
                let dx = x - p.grabX;
                let dy = y - p.grabY;
                const len = Math.hypot(dx, dy);
                if (len > 0) {
                  const k = (PULL_MAX * (1 - Math.exp(-len / PULL_MAX))) / len;
                  dx *= k;
                  dy *= k;
                }
                p.pullX = dx;
                p.pullY = dy;
                p.aim = aimAt(p.x, dx, dy);
              } else if (p.mode === "drag") {
                p.target = clamp(x, 0, TRACK);
              }
              wake();
            }}
            onPointerUp={(e) => {
              const p = s.current;
              if (e.pointerId !== p.pointer) return;
              p.pointer = -1;
              try {
                e.currentTarget.releasePointerCapture(e.pointerId);
              } catch {
                // ignore
              }
              release();
            }}
            onPointerCancel={(e) => {
              const p = s.current;
              if (e.pointerId !== p.pointer) return;
              p.pointer = -1;
              p.pullX = p.pullY = 0;
              if (p.mode === "aim" || p.mode === "drag") p.mode = "idle";
              release();
            }}
            onKeyDown={(e) => {
              const p = s.current;
              if (e.key === "Escape" && p.mode === "aim") {
                e.preventDefault();
                p.pullX = p.pullY = 0;
                p.mode = "idle";
                wake();
                return;
              }
              const by = e.shiftKey ? step * 5 : step;
              const now = p.value;
              let next: number | null = null;
              if (e.key === "ArrowRight" || e.key === "ArrowUp") next = now + by;
              if (e.key === "ArrowLeft" || e.key === "ArrowDown") next = now - by;
              if (e.key === "PageUp") next = now + step * 5;
              if (e.key === "PageDown") next = now - step * 5;
              if (e.key === "Home") next = min;
              if (e.key === "End") next = max;
              if (next === null) return;
              e.preventDefault();
              const snapped = snapValue(next, min, max, step);
              const x = toTrackX(snapped, min, max);
              p.mode = "idle";
              p.x = p.target = x;
              p.vx = 0;
              p.instant = true;
              wake();
            }}
          >
            {Array.from({ length: N }, (_, i) => (
              <span
                key={i}
                ref={(el) => {
                  bars.current[i] = el;
                }}
                className="psling__bar"
              />
            ))}
            <svg className="psling__arcs" aria-hidden="true">
              <path ref={arc} className="psling__arc" />
              <path ref={trail} className="psling__trail" />
              <path ref={band} className="psling__band" />
            </svg>
            <span ref={ghost} className="psling__ghost" aria-hidden="true" />
            <span ref={ball} className="psling__ball" aria-hidden="true" />
          </div>
          <span ref={reading} className="psling__value" aria-hidden="true">
            {initialLabel}
          </span>
        </div>
      </div>
      {hint && <p className="psling__hint">Kéo thanh hoặc kéo viên bi để bắn tới mức mong muốn.</p>}
    </div>
  );
}

export default SlingSlider;
