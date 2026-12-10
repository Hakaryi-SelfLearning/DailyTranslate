import { useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  type Transition,
} from "motion/react";
import { ArrowUpDown, ChevronLeft, ChevronRight, RotateCw } from "lucide-react";
import "./swap-card.css";

export interface SwapCardProps {
  front: ReactNode;
  back: ReactNode;
  flipped: boolean;
  onFlip: () => void;
  cardKey: string | number;
  onNext?: () => void;
  onPrev?: () => void;
  frontLabel?: string;
  backLabel?: string;
  prevLabel?: string;
  nextLabel?: string;
  flipLabel?: string;
  footer?: ReactNode;
  theme?: "light" | "dark";
  className?: string;
}

const morph: Transition = { type: "spring", visualDuration: 0.42, bounce: 0.16 };
const fade: Transition = { duration: 0.2, ease: [0.25, 0.1, 0.25, 1] };

export function SwapCard({
  front,
  back,
  flipped,
  onFlip,
  cardKey,
  onNext,
  onPrev,
  frontLabel = "Mặt trước (L1)",
  backLabel = "Mặt sau (L2)",
  prevLabel = "Thẻ trước",
  nextLabel = "Thẻ tiếp",
  flipLabel = "Lật thẻ",
  footer,
  theme,
  className,
}: SwapCardProps) {
  const reduced = useReducedMotion();
  const [hover, setHover] = useState(false);

  const mx = useMotionValue(-200);
  const my = useMotionValue(-200);
  const glow = useMotionTemplate`radial-gradient(240px circle at ${mx}px ${my}px, var(--pswap-glow), transparent 70%)`;

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    mx.set(e.clientX - r.left);
    my.set(e.clientY - r.top);
  };

  return (
    <div className={["pswap", className].filter(Boolean).join(" ")} data-theme={theme ?? undefined}>
      <div className="pswap__stage">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={cardKey}
            className="pswap__cardWrap"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97, filter: "blur(4px)" }}
            animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.97, filter: "blur(4px)" }}
            transition={{ ...morph, opacity: fade, filter: fade }}
          >
            <motion.button
              type="button"
              className="pswap__faceBtn"
              data-flipped={flipped || undefined}
              aria-pressed={flipped}
              aria-label={`${flipped ? backLabel : frontLabel} — ${flipLabel}`}
              onClick={onFlip}
              onPointerMove={onPointerMove}
              onHoverStart={() => setHover(true)}
              onHoverEnd={() => setHover(false)}
              whileTap={reduced ? undefined : { scale: 0.985 }}
              transition={morph}
            >
              <motion.span
                aria-hidden="true"
                className="pswap__glow"
                style={{ background: glow }}
                initial={false}
                animate={{ opacity: hover ? 1 : 0 }}
                transition={fade}
              />

              <div className="pswap__faceTop">
                <span className="pswap__sidePill" data-flipped={flipped || undefined}>
                  {flipped ? backLabel : frontLabel}
                </span>
                <motion.span
                  className="pswap__flipBadge"
                  animate={reduced ? undefined : { rotate: flipped ? 180 : 0 }}
                  transition={morph}
                  aria-hidden="true"
                >
                  <RotateCw size={14} />
                </motion.span>
              </div>

              <div className="pswap__faceBody">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={flipped ? "back" : "front"}
                    className="pswap__content"
                    initial={
                      reduced
                        ? { opacity: 0 }
                        : { opacity: 0, rotateX: flipped ? -18 : 18, y: 8, filter: "blur(3px)" }
                    }
                    animate={{ opacity: 1, rotateX: 0, y: 0, filter: "blur(0px)" }}
                    exit={
                      reduced
                        ? { opacity: 0 }
                        : { opacity: 0, rotateX: flipped ? 18 : -18, y: -8, filter: "blur(3px)" }
                    }
                    transition={{ ...morph, opacity: fade, filter: fade }}
                  >
                    {flipped ? back : front}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.button>
          </motion.div>
        </AnimatePresence>

        {(onPrev || onNext || footer) && (
          <div className="pswap__controls">
            {onPrev && (
              <motion.button
                type="button"
                className="pswap__navBtn"
                onClick={onPrev}
                whileTap={reduced ? undefined : { scale: 0.95 }}
                transition={morph}
              >
                <ChevronLeft size={16} aria-hidden="true" />
                <span>{prevLabel}</span>
              </motion.button>
            )}

            <motion.button
              type="button"
              className="pswap__flipBtn"
              onClick={onFlip}
              whileHover={reduced ? undefined : { scale: 1.04 }}
              whileTap={reduced ? undefined : { scale: 0.92 }}
              transition={morph}
            >
              <motion.span
                className="pswap__flipIcon"
                animate={reduced ? undefined : { rotate: flipped ? 180 : 0 }}
                transition={morph}
                aria-hidden="true"
              >
                <ArrowUpDown size={15} />
              </motion.span>
              <span>{flipLabel}</span>
            </motion.button>

            {onNext && (
              <motion.button
                type="button"
                className="pswap__navBtn"
                onClick={onNext}
                whileTap={reduced ? undefined : { scale: 0.95 }}
                transition={morph}
              >
                <span>{nextLabel}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </motion.button>
            )}

            {footer && <div className="pswap__footer">{footer}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

export default SwapCard;
