import { splitLocalePath, withLocalePrefix } from "./lib/locale";
import { DeleteFile } from "./DeleteFile";
import { addResult, oldestFirst, type UploadGroup } from "./lib/uploadGroup";
import { TextEditor, FormatPicker } from "./TextShare";
import { detectFormat, type TextMode } from "./lib/text";
import { ClientDownloads } from "./ClientDownloads";
import { CopyBlock } from "./Copy";
import { useLanguage } from "./i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { AgentSetup } from "./AgentSetup";
import { receiverPrompt } from "./lib/transfer";
import { anonymousName } from "./lib/name";
import { navigate } from "./App";
import { formatDuration, formatRemaining, lifetimeSlug, parseExpire } from "./lib/expire";
import { curlDownloadCommand, curlUploadCommand, formatBytes, formatWhen } from "./lib/format";
import { MAX_BYTES, MAX_FILES, PRESETS } from "./lib/limits";
import { ORIGIN } from "./lib/host";
import { renderSVG } from "uqr";

type Mode = "file" | "link" | "text";
type Custom = "duration" | "clock";

type UploadData = {
  url: string;
  download: string;
  delete_url?: string;
  id: string;
  name: string;
  size: number;
  expires: string | null;
  expires_in: number | null;
};

type Recent = UploadData;

type Health = {
  bot?: { configured: boolean; username?: string };
};

const ANONYMIZE_KEY = "tmpfiles.anonymize";
const RECENT_KEY = "tmpfiles.recent";

function durationParts(value: number) {
  for (const [scale, unit] of [
    [86400, "d"],
    [3600, "h"],
    [60, "m"],
  ] as const) {
    if (value % scale === 0) return [String(value / scale), unit] as const;
  }
  return [String(value), "s"] as const;
}

export function Home({ initial }: { initial: number }) {
  const preset = PRESETS.some((p) => p.seconds === initial);
  const [count, suffix] = durationParts(preset ? 21600 : initial);
  const { t, lang, duration } = useLanguage();
  const [anonymize, setAnonymize] = useState(() => {
    try {
      return localStorage.getItem(ANONYMIZE_KEY) === "true";
    } catch {
      return false;
    }
  });

  function changeAnonymize(checked: boolean) {
    setAnonymize(checked);
    try {
      localStorage.setItem(ANONYMIZE_KEY, String(checked));
    } catch {
      // Keep the in-page choice when browser storage is unavailable.
    }
  }

  const [mode, setMode] = useState<Mode>("file");
  const [files, setFiles] = useState<File[]>([]);
  const [current, setCurrent] = useState(0);
  const [text, setText] = useState("");
  const [formatMode, setFormatMode] = useState<TextMode>("auto");
  const format = useMemo(() => (formatMode === "auto" ? detectFormat(text) : formatMode), [text, formatMode]);
  const [link, setLink] = useState("");
  const [seconds, setSeconds] = useState(initial);
  const [custom, setCustom] = useState<Custom | null>(preset ? null : "duration");
  const [amount, setAmount] = useState(count);
  const [unit, setUnit] = useState<string>(suffix);
  const [clock, setClock] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [completedId, setCompletedId] = useState("");
  const [group, setGroup] = useState<UploadGroup<UploadData>>({ items: [], lastFileAt: null });
  const [recent, setRecent] = useState<Recent[]>(() => readRecent());
  const [health, setHealth] = useState<Health | null>(null);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    void fetch("/api/v1/health")
      .then((response) => response.json())
      .then((body: unknown) => {
        if (body && typeof body === "object") setHealth(body as Health);
      })
      .catch(() => setHealth(null));
  }, []);

  const expiryError = useMemo(() => {
    if (custom === "duration") {
      const parsed = parseExpire(`${amount}${unit}`);
      return "error" in parsed ? parsed.error : "";
    }
    if (custom === "clock") {
      if (!clock) return "Pick a time.";
      const parsed = parseExpire(clock);
      return "error" in parsed ? parsed.error : "";
    }
    return "";
  }, [amount, clock, custom, unit]);

  useEffect(() => {
    const route = splitLocalePath(location.pathname);
    if (custom === "clock" || expiryError) {
      history.replaceState(history.state, "", withLocalePrefix(route.prefix, "/") + location.search + location.hash);
      return;
    }
    const slug = lifetimeSlug(seconds);
    const path = withLocalePrefix(route.prefix, route.path === "/" && seconds === 3600 ? "/" : "/" + slug);
    if (location.pathname !== path) history.replaceState(history.state, "", path + location.search + location.hash);
  }, [seconds, custom, expiryError]);
  const commandLifetime = custom === "clock" && !expiryError
    ? new Date(clock).toISOString()
    : seconds === -1 ? "permanent" : seconds;
  const removesAt = custom === "clock" ? Date.parse(clock) : now + seconds * 1000;
  const bot = health?.bot?.configured ? health.bot.username : undefined;

  function applyPreset(next: number) {
    setCustom(null);
    setSeconds(next);
    setError("");
  }

  function applyCustom(next: Custom) {
    setCustom(next);
    if (next === "duration") {
      const parsed = parseExpire(`${amount}${unit}`);
      if ("seconds" in parsed) setSeconds(parsed.seconds);
    }
    if (next === "clock" && clock) {
      const parsed = parseExpire(clock);
      if ("seconds" in parsed) setSeconds(parsed.seconds);
    }
  }

  function onDuration(nextAmount: string, nextUnit: string) {
    setAmount(nextAmount);
    setUnit(nextUnit);
    const parsed = parseExpire(`${nextAmount}${nextUnit}`);
    if ("seconds" in parsed) setSeconds(parsed.seconds);
  }

  function onClock(value: string) {
    setClock(value);
    const parsed = parseExpire(value);
    if ("seconds" in parsed) setSeconds(parsed.seconds);
  }

  async function submit(picked?: File[], pasted?: string) {
    if (progress !== null) return;
    const sharingText = !picked && mode === "text";
    if (sharingText && !text.trim()) return;
    const active = sharingText
      ? [new File([text], "note." + format, { type: format === "md" ? "text/markdown" : "text/plain" })]
      : oldestFirst(picked ?? files);
    const target = pasted ?? link;
    const isFile = !!picked || mode !== "link";
    setError("");
    const lifetime = custom === "clock" ? new Date(clock).toJSON() : seconds === -1 ? "permanent" : seconds;
    if (!lifetime || "error" in parseExpire(lifetime)) return setError("Choose a valid lifetime.");
    if (expiryError) {
      setError(expiryError);
      return;
    }
    if (isFile && active.length === 0) {
      setError("Choose a file first.");
      return;
    }
    if (isFile && active.length > MAX_FILES) {
      setError(t("Choose {n} files at most.", { n: MAX_FILES }));
      return;
    }
    const oversized = isFile ? active.filter((item) => item.size > MAX_BYTES) : [];
    if (oversized.length) {
      setError(`${t("Files must be 3 GB or smaller.")} ${oversized.map((item) => item.name).join(", ")}`);
      return;
    }
    if (!isFile && !target.trim()) {
      setError("Paste a link first.");
      return;
    }

    const startedAt = Date.now();
    let lastSuccess = "";
    setCompletedId("");
    setProgress(0);
    const uploads =
      anonymize && isFile
        ? await Promise.all(
            active.map(async (file) => new File([file], await anonymousName(file.name), { type: file.type })),
          )
        : active;
    setFiles(isFile ? uploads : []);
    const failures: string[] = [];
    for (const [index, item] of (isFile ? uploads : [null]).entries()) {
      setCurrent(index);
      setProgress(0);
      try {
        const data =
          item && item.size > MULTIPART_THRESHOLD
            ? await uploadChunked(item, lifetime, setProgress)
            : await upload(formBody(lifetime, item ?? target.trim(), anonymize && !item), setProgress);
        const completedAt = Date.now();
        const sameSelection = !!lastSuccess;
        lastSuccess = data.id;
        setGroup((previous) =>
          addResult(previous, data, startedAt, completedAt, isFile && !sharingText, sameSelection),
        );
        setRecent((previous) => {
          const next = [data, ...previous.filter((entry) => entry.id !== data.id)].slice(0, MAX_FILES);
          localStorage.setItem(RECENT_KEY, JSON.stringify(next));
          return next;
        });
        if (!item) setLink("");
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "The upload did not finish.";
        failures.push(item && active.length > 1 ? `${item.name}: ${t(message)}` : message);
      }
    }
    setError(failures.join("\n"));
    setFiles([]);
    setProgress(null);
    setCompletedId(lastSuccess);
  }

  const submitRef = useRef(submit);

  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      if (mode === "text" || event.target instanceof HTMLInputElement) return;
      const pasted = clipboardFiles(event.clipboardData);
      if (!pasted.length) return;
      event.preventDefault();
      setMode("file");
      void submitRef.current(pasted);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [mode]);

  return (
    <div className="space-y-8">
      <section>
        <h1 className="wordmark font-serif italic leading-tight text-ink text-[clamp(1.65rem,7.2vw,3.75rem)]">
          {t("Leave files. Take links.")}
        </h1>
        <p className="mt-2 max-w-3xl text-base text-muted">
          {seconds === -1
            ? t("Your files will stay available until you delete them. Keep your delete link handy.")
            : t("Your files will be available for {time}.", { time: duration(formatDuration(seconds), true) })}
        </p>
      </section>

      <section className="rounded-3xl border border-line bg-card p-4 shadow-[0_20px_50px_rgb(28_25_21/6%)] sm:p-6">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-2 sm:gap-x-2">
          <Choice active={mode === "file"} onClick={() => setMode("file")}>
            {t("File")}
          </Choice>
          <Choice active={mode === "link"} onClick={() => setMode("link")}>
            {t("Link")}
          </Choice>
          <div className="flex max-w-full items-center gap-2">
            <Choice active={mode === "text"} onClick={() => setMode("text")}>
              {t("Text")}
            </Choice>
            {mode === "text" && (
              <FormatPicker mode={formatMode} onMode={setFormatMode} format={format} busy={progress !== null} />
            )}
          </div>
          <label
            className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-muted"
            title={t("Replace the filename with a random hash and keep its extension. File contents stay unchanged.")}
          >
            <input
              type="checkbox"
              className="anonymize-check"
              checked={anonymize}
              disabled={progress !== null}
              onChange={(event) => changeAnonymize(event.target.checked)}
            />
            {t("Anonymize filename")}
          </label>
        </div>

        {mode === "text" ? (
          <TextEditor text={text} onText={setText} format={format} busy={progress !== null} />
        ) : mode === "file" ? (
          <label
            className={`mt-4 flex min-h-52 cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 text-center transition ${
              dragOver ? "border-pine bg-pine/5" : "border-line bg-paper/60"
            }`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              const dropped = Array.from(event.dataTransfer.files);
              if (dropped.length) void submit(dropped);
            }}
          >
            <input
              className="sr-only"
              type="file"
              multiple
              disabled={progress !== null}
              onChange={(event) => {
                const picked = Array.from(event.target.files ?? []);
                event.target.value = "";
                if (picked.length) void submit(picked);
              }}
            />
            <span className="font-serif text-2xl break-all text-ink">
              {files.length === 0
                ? t("Drop your files here")
                : files.length === 1
                  ? files[0].name
                  : t("{n} files", { n: files.length })}
            </span>
            <span className="mt-2 text-base text-muted">
              {files.length
                ? formatBytes(files.reduce((sum, item) => sum + item.size, 0))
                : t("Choose files from your device or paste with ⌘V or Ctrl+V. Up to {n} files, 3 GB each.", {
                    n: MAX_FILES,
                  })}
            </span>
          </label>
        ) : (
          <label className="mt-4 block">
            <span className="text-sm text-muted">{t("Public http or https link")}</span>
            <input
              className="mt-2 w-full rounded-2xl border border-line bg-paper px-4 py-3 text-ink"
              type="url"
              value={link}
              placeholder="https://example.com/notes.pdf"
              onChange={(event) => setLink(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void submit();
              }}
              onPaste={(event) => {
                const text = event.clipboardData.getData("text").trim();
                if (/^https?:\/\/\S+$/.test(text)) {
                  setLink(text);
                  void submit(undefined, text);
                }
              }}
            />
          </label>
        )}

        <div className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm tracking-[0.12em] text-muted uppercase">{t("Lifetime")}</h2>
            <p className="text-sm text-ink">
              {expiryError
                ? ""
                : seconds === -1
                  ? t("Never expires")
                  : t("Deletes {time}", { time: formatWhen(removesAt, lang) })}
            </p>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {PRESETS.map((preset) => (
              <button
                key={t(preset.label)}
                type="button"
                className={`rounded-full px-3 py-1.5 text-sm ${
                  custom === null && seconds === preset.seconds ? "bg-ink text-paper" : "bg-paper-deep text-ink"
                }`}
                onClick={() => applyPreset(preset.seconds)}
              >
                {t(preset.label)}
              </button>
            ))}
            <button
              type="button"
              className={`rounded-full px-3 py-1.5 text-sm ${custom ? "bg-ink text-paper" : "bg-paper-deep text-ink"}`}
              onClick={() => applyCustom(custom ?? "duration")}
            >
              {t("Custom")}
            </button>
            {custom && (
              <div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-paper px-2 py-1">
                <div className="flex shrink-0 gap-1 text-sm">
                  <button
                    type="button"
                    aria-pressed={custom === "duration"}
                    className={`rounded-full px-2 py-1 ${custom === "duration" ? "bg-paper-deep text-ink" : "text-muted"}`}
                    onClick={() => applyCustom("duration")}
                  >
                    {t("Duration")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={custom === "clock"}
                    className={`rounded-full px-2 py-1 ${custom === "clock" ? "bg-paper-deep text-ink" : "text-muted"}`}
                    onClick={() => applyCustom("clock")}
                  >
                    {t("Clock")}
                  </button>
                </div>
                {custom === "duration" ? (
                  <div className="flex max-w-full gap-2 text-sm">
                    <input
                      className="w-16 shrink-0 rounded-xl border border-line bg-card px-2 py-1"
                      inputMode="numeric"
                      value={amount}
                      aria-label={t("Amount")}
                      onChange={(event) => onDuration(event.target.value, unit)}
                    />
                    <select
                      className="duration-unit min-w-0 rounded-xl border border-line bg-card py-1"
                      value={unit}
                      aria-label={t("Unit")}
                      onChange={(event) => onDuration(amount, event.target.value)}
                    >
                      <option value="s">{t("seconds")}</option>
                      <option value="m">{t("minutes")}</option>
                      <option value="h">{t("hours")}</option>
                      <option value="d">{t("days")}</option>
                    </select>
                  </div>
                ) : (
                  <input
                    className="min-w-0 max-w-full rounded-xl border border-line bg-card px-2 py-1 text-sm"
                    type="datetime-local"
                    value={clock}
                    aria-label={t("Delete at")}
                    onChange={(event) => onClock(event.target.value)}
                  />
                )}
              </div>
            )}
            {progress !== null && (
              <div
                role="status"
                className="flex min-w-0 basis-full items-center gap-3 py-1 text-sm text-pine lg:ml-2 lg:flex-1"
              >
                <span className="shrink-0 tabular-nums">
                  {files.length > 1 && `${current + 1}/${files.length} · `}
                  {progress < 100 ? t("Uploading {n}%", { n: progress }) : t("Storing the file")}
                </span>
                <div className="h-1.5 min-w-10 max-w-40 flex-1 overflow-hidden rounded-full bg-paper-deep">
                  <div className="h-full bg-pine" style={{ width: `${progress}%` }} />
                </div>
                {files.length > 1 && (
                  <span className="min-w-0 truncate text-muted" title={files[current]?.name}>
                    {files[current]?.name}
                  </span>
                )}
              </div>
            )}
            {mode === "text" && (
              <button
                type="button"
                className="ml-auto cursor-pointer rounded-full bg-pine px-4 py-1.5 text-sm text-paper disabled:cursor-default disabled:opacity-50"
                onClick={() => void submit()}
                disabled={!text.trim() || !!expiryError || progress !== null}
              >
                {t("Share text")}
              </button>
            )}
          </div>

          {custom && (
            <p className={`mt-2 text-sm ${expiryError ? "text-danger" : "text-muted"}`}>
              {t(expiryError || "From 1 minute to 30 days.")}
            </p>
          )}
        </div>

        {error ? <p className="mt-4 text-sm whitespace-pre-line text-danger">{t(error)}</p> : null}
      </section>

      {group.items.length ? (
        <Results key={group.items[0].id} items={group.items} now={now} completedId={completedId} />
      ) : (
        <CopyBlock label={t(mode === "text" ? "Copy curl command" : "Copy curl command and press Tab to complete the file path")}>
          {curlUploadCommand(ORIGIN, commandLifetime, anonymize, mode === "text" ? format : undefined)}
        </CopyBlock>
      )}

      <AgentSetup />
      <ClientDownloads />

      {bot ? (
        <aside className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:gap-5">
          <h2 className="font-serif text-xl">Telegram</h2>
          <p className="text-base text-muted">
            {t("Send a file to")}{" "}
            <a className="text-pine" href={`https://t.me/${bot}`}>
              @{bot}
            </a>
            {". "}
            {t("Use /expire 12h to change the default or add 30m as a caption for one file.")}
          </p>
        </aside>
      ) : null}

      <section className="min-w-0">
        <h2 className="font-serif text-2xl">{t("Your recent uploads")}</h2>
        {recent.length === 0 ? (
          <p className="mt-2 text-base text-muted">
            {t("You’ll find files uploaded from this browser here. Clearing site data removes this list.")}
          </p>
        ) : (
          <ul className="mt-3 grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
            {recent.map((item) => (
              <li key={item.id} className="min-w-0 border-t border-line/70">
                <button
                  type="button"
                  className="group flex h-full w-full cursor-pointer flex-col items-start gap-1 py-3 text-start"
                  title={item.name}
                  onClick={() => openFilePage(item)}
                >
                  <span className="max-w-full text-sm text-ink decoration-line underline-offset-4 group-hover:underline [overflow-wrap:anywhere]">
                    {item.name}
                  </span>
                  <span className="text-xs text-muted">
                    {item.expires
                      ? t("Deletes {time}", { time: formatWhen(Date.parse(item.expires), lang) })
                      : t("Permanent")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function Results({ items, now, completedId }: { items: UploadData[]; now: number; completedId: string }) {
  const { t, lang } = useLanguage();
  const [removed, setRemoved] = useState<string[]>([]);
  const live = items.filter((item) => !removed.includes(item.id) && (!item.expires || Date.parse(item.expires) > now));
  const commands = live.map((item) => curlDownloadCommand(item.name, item.download));
  const commandText = commands.join("\n");
  const [copyNotice, setCopyNotice] = useState("");
  const attempted = useRef("");
  useEffect(() => {
    if (!completedId) {
      setCopyNotice("");
      return;
    }
    if (attempted.current === completedId || !commandText) return;
    attempted.current = completedId;
    async function copyDownloads() {
      try {
        await navigator.clipboard.writeText(commandText);
        setCopyNotice("Copied curl to clipboard.");
      } catch {
        setCopyNotice("Click the curl block to copy manually.");
      }
    }
    void copyDownloads();
  }, [completedId, commandText]);

  useEffect(() => {
    if (!copyNotice) return;
    const timer = window.setTimeout(() => setCopyNotice(""), 1800);
    return () => window.clearTimeout(timer);
  }, [copyNotice]);

  const merged = [
    ["Page", live.map((item) => item.url)],
    ["Direct", live.map((item) => item.download)],
    ["curl", commands],
    ["Receiver prompt", [receiverPrompt(live, lang)]],
  ] as const;

  return (
    <div className="space-y-4">
      {copyNotice && (
        <p role="status" className="text-sm text-pine">
          {t(copyNotice)}
        </p>
      )}
      {live.length > 1 ? (
        <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
          <h2 className="font-serif text-3xl">{t("All {n} files", { n: live.length })}</h2>
          {merged.map(([label, lines]) => (
            <Field key={label} label={label} value={lines.join("\n")} wrap />
          ))}
        </section>
      ) : null}
      {items.map((item) => (
        <Result key={item.id} item={item} now={now} onRemoved={() => setRemoved((ids) => [...ids, item.id])} />
      ))}
    </div>
  );
}

function Result({ item, now, onRemoved }: { item: UploadData; now: number; onRemoved: () => void }) {
  const { t, lang, duration } = useLanguage();
  const [removed, setRemoved] = useState(false);
  const left = item.expires ? Date.parse(item.expires) - now : Infinity;

  const [deleteFailed, setDeleteFailed] = useState(false);
  async function remove() {
    if (!item.delete_url) return;
    const response = await fetch(item.delete_url, { method: "DELETE" });
    if (!response.ok) {
      setDeleteFailed(true);
      return;
    }
    setRemoved(true);
    onRemoved();
  }

  return (
    <section className="rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-serif text-3xl break-words">{removed ? t("Deleted") : item.name}</h2>
          <p className="mt-1 text-sm text-muted">
            {formatBytes(item.size)} ·{" "}
            {removed
              ? t("Removed now")
              : !item.expires
                ? t("Permanent")
                : t("{time} left", { time: duration(formatRemaining(left)) })}
          </p>
        </div>
        {removed ? null : (
          <div
            title={t("Scan to open on a phone")}
            className="shrink-0 rounded-xl bg-paper p-1.5 [&_svg]:block [&_svg]:h-24 [&_svg]:w-24"
            dangerouslySetInnerHTML={{
              __html: renderSVG(item.url, { ecc: "L", border: 0 })
                .replace('fill="white"', 'fill="#fbf8f2"')
                .replace('fill="black"', 'fill="#1c1915"'),
            }}
          />
        )}
      </div>
      {removed ? null : (
        <div className="mt-4 space-y-3">
          <Field label="Page" value={item.url} />
          <Field label="Direct" value={item.download} />
          <Field label="curl" value={curlDownloadCommand(item.name, item.download)} wrap />
          <Field label="Receiver prompt" value={receiverPrompt([item], lang)} />
          {deleteFailed && <p role="alert">{t("Delete failed.")}</p>}
          <div className="flex flex-wrap gap-3 pt-1">
            <button
              type="button"
              className="rounded-full bg-pine px-4 py-2 text-sm text-paper"
              onClick={() => openFilePage(item)}
            >
              {t("Open page")}
            </button>
            {item.delete_url && <DeleteFile name={item.name} remove={remove} />}
          </div>
        </div>
      )}
    </section>
  );
}

function Field({ label, value, wrap = false }: { label: string; value: string; wrap?: boolean }) {
  const { t } = useLanguage();
  return (
    <div className="space-y-1">
      <div className="text-xs tracking-[0.12em] text-muted uppercase">{t(label)}</div>
      <CopyBlock
        compact
        light
        clamp={label === "Receiver prompt"}
        wrap={wrap}
        label={t("Copy {label}", { label: t(label) })}
      >
        {value}
      </CopyBlock>
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`rounded-full px-2 py-1.5 text-sm sm:px-4 ${active ? "bg-ink text-paper" : "text-muted"}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

const MULTIPART_THRESHOLD = 90 * 1024 * 1024;

async function uploadChunked(
  file: File,
  expireSeconds: number | string,
  onProgress: (value: number) => void,
): Promise<UploadData> {
  const startResponse = await fetch("/api/v1/upload/multipart/start", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: file.name, size: file.size, content_type: file.type, expire: expireSeconds }),
  });
  const startPayload = (await startResponse.json()) as {
    error?: string;
    data?: { id: string; upload_id: string; part_size: number; token: string };
  };
  if (!startResponse.ok || !startPayload.data) {
    throw new Error(startPayload.error || "The upload did not start.");
  }
  const { id, upload_id: uploadId, part_size: partSize, token } = startPayload.data;

  const count = Math.ceil(file.size / partSize);
  const loaded = new Array<number>(count).fill(0);
  const report = () => onProgress(Math.min(99, Math.round((loaded.reduce((sum, n) => sum + n, 0) / file.size) * 100)));
  const parts: { part_number: number; etag: string }[] = [];

  try {
    for (let index = 0; index < count; index += 1) {
      const blob = file.slice(index * partSize, (index + 1) * partSize);
      const etag = await uploadPart(id, uploadId, index + 1, blob, (bytes) => {
        loaded[index] = bytes;
        report();
      });
      loaded[index] = blob.size;
      parts.push({ part_number: index + 1, etag });
      report();
    }
  } catch (cause) {
    await fetch(`/api/v1/upload/multipart/${id}/abort`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ upload_id: uploadId }),
    }).catch(() => undefined);
    throw cause;
  }

  onProgress(100);
  const doneResponse = await fetch(`/api/v1/upload/multipart/${id}/complete`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      upload_id: uploadId,
      parts,
      name: file.name,
      content_type: file.type,
      expire: expireSeconds,
      token,
    }),
  });
  const donePayload = (await doneResponse.json()) as { error?: string; data?: UploadData };
  if (!doneResponse.ok || !donePayload.data) {
    throw new Error(donePayload.error || "The upload did not finish.");
  }
  return donePayload.data;
}

function uploadPart(
  id: string,
  uploadId: string,
  partNumber: number,
  blob: Blob,
  onBytes: (loaded: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(
      "POST",
      `/api/v1/upload/multipart/${id}/part?upload_id=${encodeURIComponent(uploadId)}&part=${partNumber}`,
    );
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onBytes(event.loaded);
    };
    request.onerror = () => reject(new Error("The network dropped the upload."));
    request.onload = () => {
      const payload = JSON.parse(request.responseText || "{}") as { error?: string; data?: { etag?: string } };
      if (request.status >= 200 && request.status < 300 && payload.data?.etag) {
        resolve(payload.data.etag);
        return;
      }
      reject(new Error(payload.error || "A part of the file did not upload."));
    };
    request.send(blob);
  });
}

function formBody(expireSeconds: number | string, source: File | string, anonymize: boolean): FormData {
  const body = new FormData();
  if (anonymize) body.set("anonymize", "1");
  body.set("expire", String(expireSeconds));
  body.set(typeof source === "string" ? "url" : "file", source);
  return body;
}

function upload(body: FormData, onProgress: (value: number) => void): Promise<UploadData> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/v1/upload");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    };
    request.onerror = () => reject(new Error("The network dropped the upload."));
    request.onload = () => {
      const payload = JSON.parse(request.responseText || "{}") as {
        status?: string;
        error?: string;
        data?: UploadData;
      };
      if (request.status >= 200 && request.status < 300 && payload.data) {
        resolve(payload.data);
        return;
      }
      reject(new Error(payload.error || "The upload did not finish."));
    };
    request.send(body);
  });
}

function readRecent(): Recent[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]") as Recent[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const PASTE_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/bmp": "bmp",
  "image/svg+xml": "svg",
  "text/plain": "txt",
};

function normalizePastedFile(file: File): File {
  const named = file.name.trim()
    ? file
    : new File([file], `paste.${PASTE_EXTENSIONS[file.type] ?? "bin"}`, {
        type: file.type,
        lastModified: file.lastModified,
      });
  const stamp = Math.floor(Date.now() / 1000);
  const dot = named.name.lastIndexOf(".");
  const stamped = dot > 0 ? `${named.name.slice(0, dot)}-${stamp}${named.name.slice(dot)}` : `${named.name}-${stamp}`;
  return new File([named], stamped, { type: named.type, lastModified: named.lastModified });
}

function clipboardFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const found = data.files.length
    ? Array.from(data.files)
    : Array.from(data.items, (item) => (item.kind === "file" ? item.getAsFile() : null)).filter(
        (file) => file !== null,
      );
  return found.map(normalizePastedFile);
}

function openFilePage(item: UploadData) {
  const token = item.delete_url ? new URL(item.delete_url).searchParams.get("token") : null;
  navigate(new URL(item.url).pathname, { deleteToken: token ?? undefined });
}
