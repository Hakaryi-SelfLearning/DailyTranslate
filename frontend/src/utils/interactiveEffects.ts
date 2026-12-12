import type React from "react";

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Updates --glow-x and --glow-y CSS variables for .glow-surface pointer ambient halos. */
export function handleGlowPointerMove(e: React.PointerEvent<HTMLElement>): void {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const x = ((e.clientX - rect.left) / rect.width) * 100;
  const y = ((e.clientY - rect.top) / rect.height) * 100;
  el.style.setProperty("--glow-x", `${x}%`);
  el.style.setProperty("--glow-y", `${y}%`);
}

/** Applies subtle 3D perspective tilt on .tilt-card-inner or target container. */
export function handleTiltPointerMove(
  e: React.PointerEvent<HTMLElement>,
  maxDeg = 4.5
): void {
  if (prefersReducedMotion()) return;
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const rx = ((e.clientY - rect.top) / rect.height - 0.5) * -(maxDeg * 2);
  const ry = ((e.clientX - rect.left) / rect.width - 0.5) * (maxDeg * 2);
  el.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(4px)`;
}

/** Resets 3D tilt transform when pointer leaves. */
export function handleTiltPointerLeave(e: React.PointerEvent<HTMLElement>): void {
  e.currentTarget.style.transform = "";
}

/** Spawns a transient neon ripple burst inside a .ripple-host button/control. */
export function spawnNeonRipple(e: React.MouseEvent<HTMLElement>): void {
  if (prefersReducedMotion()) return;
  const host = e.currentTarget;
  const rect = host.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const ripple = document.createElement("span");
  ripple.className = "neon-ripple";
  const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
  const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
  ripple.style.left = `${x}px`;
  ripple.style.top = `${y}px`;
  host.appendChild(ripple);

  const cleanup = () => ripple.remove();
  ripple.addEventListener("animationend", cleanup, { once: true });
  window.setTimeout(cleanup, 650);
}
