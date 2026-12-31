import { type ReactNode, useRef, useState } from "react";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";

interface Tilt3DCardProps {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  depthOffset?: boolean;
  onClick?: () => void;
  ariaLabel?: string;
}

export function Tilt3DCard({
  children,
  className = "",
  maxTilt = 8,
  depthOffset = false,
  onClick,
  ariaLabel,
}: Tilt3DCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();
  const [isHovered, setIsHovered] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);

  const rotateX = useSpring(rawX, { stiffness: 260, damping: 24, mass: 0.6 });
  const rotateY = useSpring(rawY, { stiffness: 260, damping: 24, mass: 0.6 });
  const smoothGlareX = useSpring(glareX, { stiffness: 200, damping: 28 });
  const smoothGlareY = useSpring(glareY, { stiffness: 200, damping: 28 });

  const glareBg = useMotionTemplate`radial-gradient(360px circle at ${smoothGlareX}% ${smoothGlareY}%, rgba(136, 214, 175, 0.22), transparent 65%)`;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rawX.set((0.5 - py) * maxTilt * 2);
    rawY.set((px - 0.5) * maxTilt * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
  };

  const handleMouseLeave = () => {
    setIsHovered(false);
    rawX.set(0);
    rawY.set(0);
    glareX.set(50);
    glareY.set(50);
  };

  const interactiveProps = onClick
    ? {
        role: "button" as const,
        tabIndex: 0,
        "aria-label": ariaLabel,
        onClick,
        onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick();
          }
        },
      }
    : {};

  return (
    <div style={{ perspective: "1100px" }} className="h-full">
      <motion.div
        ref={ref}
        onMouseEnter={() => setIsHovered(true)}
        onMouseMove={handleMouseMove}
        onMouseLeave={handleMouseLeave}
        style={
          prefersReducedMotion
            ? undefined
            : {
                rotateX,
                rotateY,
                transformStyle: depthOffset ? "preserve-3d" : "flat",
              }
        }
        whileTap={onClick && !prefersReducedMotion ? { scale: 0.985 } : undefined}
        className={`relative h-full will-change-transform ${onClick ? "cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary dark:focus-visible:ring-dark-primary" : ""} ${className}`}
        {...interactiveProps}
      >
        {!prefersReducedMotion && (
          <motion.div
            aria-hidden="true"
            style={{ background: glareBg }}
            animate={{ opacity: isHovered ? 1 : 0 }}
            transition={{ duration: 0.25 }}
            className="pointer-events-none absolute inset-0 rounded-[inherit] z-10"
          />
        )}
        <div
          className="relative z-20 h-full"
          style={depthOffset && !prefersReducedMotion ? { transform: "translateZ(18px)" } : undefined}
        >
          {children}
        </div>
      </motion.div>
    </div>
  );
}
