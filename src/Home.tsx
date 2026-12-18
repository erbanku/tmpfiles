import { useEffect, useMemo, useState } from "react";
import { navigate } from "./App";
import { formatDuration, formatRemaining, parseExpire } from "./lib/expire";
import { curlDownloadCommand, formatBytes, formatWhen } from "./lib/format";
import { DEFAULT_EXPIRE_SECONDS, MAX_BYTES, PRESETS } from "./lib/limits";

type Mode = "file" | "link";
type Custom = "duration" | "clock";

type UploadData = {
  url: string;
  download: string;
  delete_url?: string;
  id: string;
  name: string;
  size: number;
  expires: string;
  expires_in: number;
};

type Recent = UploadData;

type Health = {
  bot?: { configured: boolean; username?: string };
};

const RECENT_KEY = "tmpfiles.recent";

export function Home() {
  const [mode, setMode] = useState<Mode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [link, setLink] = useState("");
  const [seconds, setSeconds] = useState(DEFAULT_EXPIRE_SECONDS);
  const [custom, setCustom] = useState<Custom | null>(null);
  const [amount, setAmount] = useState("6");
  const [unit, setUnit] = useState("h");
  const [clock, setClock] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<UploadData | null>(null);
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

  const removesAt = now + seconds * 1000;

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

  async function submit() {
    setError("");
    setResult(null);
    if (expiryError) {
      setError(expiryError);
      return;
    }
    if (mode === "file" && !file) {
      setError("Choose a file first.");
      return;
    }
    if (mode === "file" && file && file.size > MAX_BYTES) {
      setError("Files must be 100 MB or smaller.");
      return;
    }
    if (mode === "link" && !link.trim()) {
      setError("Paste a link first.");
      return;
    }

    const body = new FormData();
    body.set("expire", String(seconds));
    if (mode === "file" && file) body.set("file", file);
    if (mode === "link") body.set("url", link.trim());

    setProgress(0);
    try {
      const data = await upload(body, setProgress);
      setResult(data);
      const next = [data, ...recent.filter((item) => item.id !== data.id)].slice(0, 6);
      setRecent(next);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      setFile(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The upload did not finish.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-serif leading-tight tracking-tight whitespace-nowrap text-ink text-[clamp(1.05rem,5.4vw,3.75rem)]">
          Leave a file. Take a link.
        </h1>
        <p className="mt-4 max-w-3xl text-lg text-muted">
          It is deleted after {formatDuration(seconds)} unless you pick another time. The usual choice is 15 minutes.
        </p>
      </section>

      <section className="rounded-3xl border border-line bg-card p-4 shadow-[0_20px_50px_rgb(28_25_21/6%)] sm:p-6">
        <div className="flex gap-2">
          <Choice active={mode === "file"} onClick={() => setMode("file")}>
            File
          </Choice>
          <Choice active={mode === "link"} onClick={() => setMode("link")}>
            Link
          </Choice>
        </div>

        {mode === "file" ? (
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
              const dropped = event.dataTransfer.files[0];
              if (dropped) setFile(dropped);
            }}
          >
            <input
              className="sr-only"
              type="file"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
            <span className="font-serif text-2xl text-ink">{file ? file.name : "Drop a file here"}</span>
            <span className="mt-2 text-sm text-muted">
              {file ? formatBytes(file.size) : "or choose one from this device. 100 MB at most."}
            </span>
          </label>
        ) : (
          <label className="mt-4 block">
            <span className="text-sm text-muted">Public http or https link</span>
            <input
              className="mt-2 w-full rounded-2xl border border-line bg-paper px-4 py-3 text-ink"
              value={link}
              placeholder="https://example.com/notes.pdf"
              onChange={(event) => setLink(event.target.value)}
            />
          </label>
        )}

        <div className="mt-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-sm tracking-[0.12em] text-muted uppercase">Lifetime</h2>
            <p className="text-sm text-ink">Deletes {formatWhen(removesAt)}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`rounded-full px-3 py-1.5 text-sm ${
                  custom === null && seconds === preset.seconds
                    ? "bg-ink text-paper"
                    : "bg-paper-deep text-ink"
                }`}
                onClick={() => applyPreset(preset.seconds)}
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              className={`rounded-full px-3 py-1.5 text-sm ${custom ? "bg-ink text-paper" : "bg-paper-deep text-ink"}`}
              onClick={() => applyCustom(custom ?? "duration")}
            >
              Set time
            </button>
          </div>

          {custom ? (
            <div className="mt-4 rounded-2xl bg-paper px-4 py-4">
              <div className="flex gap-3 text-sm">
                <button type="button" className={custom === "duration" ? "text-ink" : "text-muted"} onClick={() => applyCustom("duration")}>
                  Duration
                </button>
                <button type="button" className={custom === "clock" ? "text-ink" : "text-muted"} onClick={() => applyCustom("clock")}>
                  Clock
                </button>
              </div>
              {custom === "duration" ? (
                <div className="mt-3 flex gap-2">
                  <input
                    className="w-28 rounded-xl border border-line bg-card px-3 py-2"
                    inputMode="numeric"
                    value={amount}
                    aria-label="Amount"
                    onChange={(event) => onDuration(event.target.value, unit)}
                  />
                  <select
                    className="rounded-xl border border-line bg-card px-3 py-2"
                    value={unit}
                    aria-label="Unit"
                    onChange={(event) => onDuration(amount, event.target.value)}
                  >
                    <option value="m">minutes</option>
                    <option value="h">hours</option>
                    <option value="d">days</option>
                  </select>
                </div>
              ) : (
                <input
                  className="mt-3 w-full rounded-xl border border-line bg-card px-3 py-2"
                  type="datetime-local"
                  value={clock}
                  aria-label="Delete at"
                  onChange={(event) => onClock(event.target.value)}
                />
              )}
              {expiryError ? <p className="mt-2 text-sm text-danger">{expiryError}</p> : null}
              <p className="mt-2 text-sm text-muted">From 1 minute to 7 days.</p>
            </div>
          ) : null}
        </div>

        {error ? <p className="mt-4 text-sm text-danger">{error}</p> : null}
        {progress !== null ? (
          <div className="mt-4">
            <div className="h-1.5 overflow-hidden rounded-full bg-paper-deep">
              <div className="h-full bg-pine" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-2 text-sm text-muted">{progress < 100 ? `Uploading ${progress}%` : "Storing the file"}</p>
          </div>
        ) : null}

        <button
          type="button"
          className="mt-5 w-full rounded-2xl bg-pine px-4 py-3 text-paper disabled:opacity-60 sm:w-auto"
          disabled={progress !== null}
          onClick={() => void submit()}
        >
          {progress !== null ? "Working" : "Upload"}
        </button>
      </section>

      {result ? <Result item={result} now={now} /> : null}

      <section className="grid gap-6 sm:grid-cols-2">
        <article>
          <h2 className="font-serif text-2xl">On this desk</h2>
          {recent.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Uploads from this browser show up here until you clear the site data.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {recent.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="text-left text-sm text-ink underline decoration-line underline-offset-4"
                    onClick={() => navigate(pagePath(item))}
                  >
                    {item.name}
                  </button>
                  <span className="mt-0.5 block text-xs text-muted">Deletes {formatWhen(Date.parse(item.expires))}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
        <article>
          <h2 className="font-serif text-2xl">Telegram</h2>
          {health?.bot?.configured && health.bot.username ? (
            <p className="mt-2 text-sm text-muted">
              Send a file to{" "}
              <a className="text-pine" href={`https://t.me/${health.bot.username}`}>
                @{health.bot.username}
              </a>
              . <code>/expire 12h</code> changes your default. A caption of <code>30m</code> covers one file.
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted">
              The bot accepts a file and replies with the same kind of link. It appears here once the bot token is on the Worker. Commands are <code>/expire</code>, <code>/expire 2d</code>, and <code>/help</code>.
            </p>
          )}
        </article>
      </section>
    </div>
  );
}

function Result({ item, now }: { item: UploadData; now: number }) {
  const [copied, setCopied] = useState("");
  const [removed, setRemoved] = useState(false);
  const left = Date.parse(item.expires) - now;

  async function copy(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(label);
  }

  async function remove() {
    if (!item.delete_url) return;
    const response = await fetch(item.delete_url, { method: "DELETE" });
    if (!response.ok) {
      setCopied("Delete failed");
      return;
    }
    setRemoved(true);
  }

  return (
    <section className="rounded-3xl border border-line bg-card p-5">
      <h2 className="font-serif text-3xl">{removed ? "Deleted" : item.name}</h2>
      <p className="mt-1 text-sm text-muted">
        {formatBytes(item.size)} · {removed ? "Removed now" : `${formatRemaining(left)} left`}
      </p>
      {removed ? null : (
        <div className="mt-4 space-y-3">
          <Field label="Page" value={item.url} onCopy={() => void copy("Page", item.url)} copied={copied === "Page"} />
          <Field
            label="Direct"
            value={item.download}
            onCopy={() => void copy("Direct", item.download)}
            copied={copied === "Direct"}
          />
          <Field
            label="curl"
            value={curlDownloadCommand(item.name, item.download)}
            onCopy={() => void copy("curl", curlDownloadCommand(item.name, item.download))}
            copied={copied === "curl"}
            wrap
          />
          <div className="flex flex-wrap gap-3 pt-1">
            <button type="button" className="rounded-full bg-pine px-4 py-2 text-sm text-paper" onClick={() => navigate(pagePath(item))}>
              Open page
            </button>
            {item.delete_url ? (
              <button type="button" className="rounded-full border border-line px-4 py-2 text-sm" onClick={() => void remove()}>
                Delete now
              </button>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

function Field({
  label,
  value,
  onCopy,
  copied,
  wrap = false,
}: {
  label: string;
  value: string;
  onCopy: () => void;
  copied: boolean;
  wrap?: boolean;
}) {
  return (
    <div>
      <div className="text-xs tracking-[0.12em] text-muted uppercase">{label}</div>
      <div className="mt-1 flex items-start gap-2">
        <code
          className={`min-w-0 flex-1 rounded-xl bg-paper px-3 py-2 text-xs text-ink ${
            wrap ? "whitespace-pre-wrap break-all" : "truncate"
          }`}
        >
          {value}
        </code>
        <button type="button" className="shrink-0 py-2 text-sm text-pine" onClick={onCopy}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </div>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      className={`rounded-full px-4 py-1.5 text-sm ${active ? "bg-ink text-paper" : "text-muted"}`}
      onClick={onClick}
    >
      {children}
    </button>
  );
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

function pagePath(item: UploadData): string {
  const parsed = new URL(item.url);
  const token = item.delete_url ? new URL(item.delete_url).searchParams.get("token") : null;
  return `${parsed.pathname}${token ? `#t=${encodeURIComponent(token)}` : ""}`;
}
