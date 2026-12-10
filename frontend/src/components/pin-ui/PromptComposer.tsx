import { useId, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { ArrowUp, Loader2 } from "lucide-react";
import "./prompt-composer.css";

export interface PromptComposerQuickAction {
  id: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

export interface PromptComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  disabled?: boolean;
  submitting?: boolean;
  submitLabel?: string;
  leftActions?: ReactNode;
  rightActions?: ReactNode;
  footerInfo?: ReactNode;
  quickActions?: PromptComposerQuickAction[];
  minRows?: number;
  ariaLabel?: string;
  id?: string;
  theme?: "light" | "dark";
  className?: string;
}

const morph: Transition = { type: "spring", visualDuration: 0.36, bounce: 0.14 };
const fade: Transition = { duration: 0.2, ease: [0.25, 0.1, 0.25, 1] };

export function PromptComposer({
  value,
  onChange,
  onSubmit,
  placeholder = "Nhập bản dịch tiếng Anh của bạn...",
  disabled = false,
  submitting = false,
  submitLabel = "Nộp bài",
  leftActions,
  rightActions,
  footerInfo,
  quickActions,
  minRows = 6,
  ariaLabel = "Translation composer",
  id,
  theme,
  className,
}: PromptComposerProps) {
  const reduced = useReducedMotion();
  const autoId = useId();
  const textareaId = id ?? autoId;
  const [focused, setFocused] = useState(false);

  const canSend = value.trim().length > 0 && !disabled && !submitting;

  const handleSubmit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    onSubmit();
  };

  const handleKeyDown = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <form
      className={["pcmp", className].filter(Boolean).join(" ")}
      data-theme={theme ?? undefined}
      data-focused={focused || undefined}
      onSubmit={handleSubmit}
    >
      {quickActions && quickActions.length > 0 && (
        <div className="pcmp__quickRow">
          {quickActions.map((qa) => (
            <motion.button
              key={qa.id}
              type="button"
              className="pcmp__quickCard"
              disabled={qa.disabled || disabled}
              onClick={qa.onClick}
              whileHover={reduced ? undefined : { y: -2 }}
              whileTap={reduced ? undefined : { scale: 0.96 }}
              transition={morph}
            >
              {qa.icon && <span className="pcmp__quickIcon" aria-hidden="true">{qa.icon}</span>}
              <span>{qa.label}</span>
            </motion.button>
          ))}
        </div>
      )}

      <div className="pcmp__surface">
        <div className="pcmp__editorWrap">
          <label htmlFor={textareaId} className="pcmp__sr">
            {ariaLabel}
          </label>
          <textarea
            id={textareaId}
            className="pcmp__textarea"
            rows={minRows}
            value={value}
            disabled={disabled}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <AnimatePresence mode="popLayout" initial={false}>
            {value === "" && (
              <motion.span
                key={placeholder}
                className="pcmp__placeholder"
                aria-hidden="true"
                initial={reduced ? { opacity: 0 } : { opacity: 0, x: 6, filter: "blur(3px)" }}
                animate={{ opacity: 1, x: 0, filter: "blur(0px)" }}
                exit={reduced ? { opacity: 0 } : { opacity: 0, x: -6, filter: "blur(3px)" }}
                transition={{ ...morph, opacity: fade, filter: fade }}
              >
                {placeholder}
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="pcmp__barFoot">
          <div className="pcmp__actionsLeft">{leftActions}</div>

          <div className="pcmp__actionsRight">
            {rightActions}
            <motion.button
              type="submit"
              className="pcmp__submit"
              disabled={!canSend}
              data-ready={canSend || undefined}
              whileTap={reduced || !canSend ? undefined : { scale: 0.96 }}
              transition={morph}
            >
              {submitting ? (
                <Loader2 size={16} className="pcmp__spin" aria-hidden="true" />
              ) : (
                <ArrowUp size={16} strokeWidth={2.4} aria-hidden="true" />
              )}
              <span>{submitLabel}</span>
            </motion.button>
          </div>
        </div>
      </div>

      {footerInfo && <div className="pcmp__footerInfo">{footerInfo}</div>}
    </form>
  );
}

export default PromptComposer;
