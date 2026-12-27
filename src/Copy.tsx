import { useEffect, useRef, useState } from "react";
import { useLanguage } from "./i18n";

function useCopy(value: string) {
  const { t } = useLanguage();
  const [status, setStatus] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Clipboard unavailable.");
    }
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setStatus(""), 1800);
  }
  return { copy, feedback: t(status), copied: status === "Copied" };
}

export function CopyButton({ value, label = "Copy prompt" }: { value: string; label?: string }) {
  const { t } = useLanguage();
  const { copy, feedback, copied } = useCopy(value);
  return (
    <button
      type="button"
      className="file-action"
      data-copied={copied}
      onClick={copy}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
      <span className="grid" aria-live="polite">
        <span className="invisible col-start-1 row-start-1" aria-hidden="true">
          {t(label)}
        </span>
        <span className="col-start-1 row-start-1">{feedback || t(label)}</span>
      </span>
    </button>
  );
}

type BlockProps = {
  highlighted?: React.ReactNode;
  children: string;
  label: string;
  light?: boolean;
  compact?: boolean;
  wrap?: boolean;
  clamp?: boolean;
};
export function CopyBlock({
  children,
  highlighted,
  label,
  light = false,
  compact = false,
  clamp = false,
  wrap = false,
}: BlockProps) {
  const { copy, feedback, copied } = useCopy(children);
  return (
    <button
      type="button"
      aria-label={label}
      title={feedback || label}
      className={`flex w-full min-w-0 cursor-pointer items-center gap-3 text-left transition-colors ${compact ? "rounded-xl px-3 py-2" : "rounded-2xl px-4 py-3"} ${light ? "bg-paper text-ink hover:bg-paper-deep" : "bg-ink text-paper hover:bg-ink/90"}`}
      onClick={(event) => {
        const selection = window.getSelection();
        if (
          event.detail &&
          selection &&
          !selection.isCollapsed &&
          event.currentTarget.contains(selection.anchorNode) &&
          (event.target as Element).closest("code")
        )
          return;
        void copy();
      }}
    >
      <code
        className={`min-w-0 flex-1 select-text ${compact ? "text-xs" : "text-sm"} ${clamp ? "line-clamp-3 whitespace-pre-wrap [overflow-wrap:anywhere]" : wrap ? "overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere]" : "truncate"} ${wrap && compact && !clamp ? "max-h-40" : ""}`}
      >
        {highlighted ?? children}
      </code>
      <span
        className={`flex shrink-0 items-center gap-1.5 text-xs ${light ? "text-pine" : "text-paper"}`}
        aria-live="polite"
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
        <span className={copied ? "sr-only" : "max-w-28"}>{feedback}</span>
      </span>
    </button>
  );
}

function CopyIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
