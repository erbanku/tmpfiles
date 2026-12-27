import { Component, type ReactNode, lazy, Suspense, useState, useEffect } from "react";
import { formats, type Format, type TextMode } from "./lib/text";
import { useLanguage } from "./i18n";
import { CopyButton } from "./Copy";
import { formatBytes } from "./lib/format";

function PlainText({ text }: { text: string }) {
  return (
    <div dir="auto" className="plain-preview whitespace-pre-wrap leading-relaxed not-italic [overflow-wrap:anywhere]">
      {text}
    </div>
  );
}

class PreviewBoundary extends Component<{ text: string; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <PlainText text={this.props.text} /> : this.props.children;
  }
}

const Preview = lazy(() => import("./TextPreview"));

export function FormatPicker({
  mode,
  onMode,
  format,
  busy,
}: {
  mode: TextMode;
  onMode: (v: TextMode) => void;
  format: Format;
  busy: boolean;
}) {
  const { t } = useLanguage();
  return (
    <select
      aria-label={t("Text format")}
      className="duration-unit format-picker rounded-xl border border-line bg-paper py-1.5 text-sm"
      value={mode}
      onChange={(e) => onMode(e.target.value as TextMode)}
      disabled={busy}
    >
      <option value="auto">
        {t("Auto")} · {t(formats[format])}
      </option>
      <option value="txt">{t("Plain text")}</option>
      <option value="md">Markdown</option>
      <optgroup label={t("Code")}>
        {Object.entries(formats)
          .slice(2)
          .map(([ext, title]) => (
            <option key={ext} value={ext}>
              {title}
            </option>
          ))}
      </optgroup>
    </select>
  );
}

export function TextEditor({
  text,
  onText,
  format,
  busy,
}: {
  text: string;
  onText: (v: string) => void;
  format: Format;
  busy: boolean;
}) {
  const { t } = useLanguage();
  const bytes = new Blob([text]).size;
  const code = format !== "md" && format !== "txt";
  return (
    <div className="mt-4">
      <textarea
        aria-label={t("Text")}
        placeholder={t("Paste or write text, Markdown or code here…")}
        value={text}
        onChange={(e) => onText(e.target.value)}
        onPaste={(e) => e.stopPropagation()}
        disabled={busy}
        spellCheck={!code}
        className={`block h-72 w-full resize-y rounded-xl border border-line bg-paper p-4 leading-relaxed ${code ? "code-editor" : ""}`}
      />
      <p className="mt-2 text-sm text-muted">
        {bytes ? formatBytes(bytes) : "0 B"} · {t("Only uploaded when you choose Share text.")}
      </p>
    </div>
  );
}

export function SharedText({ id, format }: { id: string; format: Format }) {
  const { t } = useLanguage();
  const [text, setText] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [raw, setRaw] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/v1/files/" + encodeURIComponent(id) + "/text", { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        setText(await res.text());
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id]);
  if (failed) return <p className="my-5">{t("Preview unavailable. Download the original file to view it.")}</p>;
  if (text === undefined) return <p>{t("Loading preview…")}</p>;
  return (
    <article className="my-5 rounded-2xl border border-line bg-card p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center gap-3 border-b border-line pb-3">
        <span className="mr-auto text-sm text-muted">{t(formats[format])}</span>
        {format !== "txt" && (
          <button
            type="button"
            className="cursor-pointer text-sm text-pine underline underline-offset-4"
            onClick={() => setRaw(!raw)}
          >
            {t(raw ? "Preview" : "Source")}
          </button>
        )}
        <CopyButton label="Copy text" value={text} />
      </div>
      <div className="max-h-[55vh] overflow-auto">
        {raw || format === "txt" || text.length > 100000 ? (
          <PlainText text={text} />
        ) : (
          <PreviewBoundary text={text}>
            <Suspense fallback={t("Loading preview…")}>
              <Preview text={text} format={format} />
            </Suspense>
          </PreviewBoundary>
        )}
      </div>
    </article>
  );
}
