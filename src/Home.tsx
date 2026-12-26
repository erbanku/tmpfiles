import { useEffect, useMemo, useRef, useState } from "react";
import { navigate } from "./App";
import { formatDuration, formatRemaining, parseExpire } from "./lib/expire";
import { curlDownloadCommand, formatBytes, formatWhen } from "./lib/format";
import { DEFAULT_EXPIRE_SECONDS, MAX_BYTES, MAX_FILES, PRESETS } from "./lib/limits";
import { ORIGIN } from "./lib/host";
import { renderSVG } from "uqr";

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
  const [files, setFiles] = useState<File[]>([]);
  const [current, setCurrent] = useState(0);
  const [link, setLink] = useState("");
  const [seconds, setSeconds] = useState(DEFAULT_EXPIRE_SECONDS);
  const [custom, setCustom] = useState<Custom | null>(null);
  const [amount, setAmount] = useState("6");
  const [unit, setUnit] = useState("h");
  const [clock, setClock] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [results, setResults] = useState<UploadData[]>([]);
  const [recent, setRecent] = useState<Recent[]>(() => readRecent());
  const [health, setHealth] = useState<Health | null>(null);
  const [now, setNow] = useState(Date.now());
  const [copiedCurl, setCopiedCurl] = useState(false);

  const curlCommand = `curl ${ORIGIN}/api/v1/upload/ --upload-file example.pdf`;

  async function copyCurl() {
    await navigator.clipboard.writeText(curlCommand);
    setCopiedCurl(true);
    window.setTimeout(() => setCopiedCurl(false), 1500);
  }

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
    const active = picked ?? files;
    const target = pasted ?? link;
    const isFile = picked ? true : mode === "file";
    setError("");
    setResults([]);
    if (expiryError) {
      setError(expiryError);
      return;
    }
    if (isFile && active.length === 0) {
      setError("Choose a file first.");
      return;
    }
    if (isFile && active.length > MAX_FILES) {
      setError(`Choose ${MAX_FILES} files at most.`);
      return;
    }
    const oversized = isFile ? active.filter((item) => item.size > MAX_BYTES) : [];
    if (oversized.length) {
      setError(`Files must be 3 GB or smaller: ${oversized.map((item) => item.name).join(", ")}`);
      return;
    }
    if (!isFile && !target.trim()) {
      setError("Paste a link first.");
      return;
    }

    setFiles(isFile ? active : []);
    const failures: string[] = [];
    for (const [index, item] of (isFile ? active : [null]).entries()) {
      setCurrent(index);
      setProgress(0);
      try {
        const data = item && item.size > MULTIPART_THRESHOLD
          ? await uploadChunked(item, seconds, setProgress)
          : await upload(formBody(seconds, item ?? target.trim()), setProgress);
        setResults((done) => [...done, data]);
        setRecent((previous) => {
          const next = [data, ...previous.filter((entry) => entry.id !== data.id)].slice(0, MAX_FILES);
          localStorage.setItem(RECENT_KEY, JSON.stringify(next));
          return next;
        });
        if (!item) setLink("");
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "The upload did not finish.";
        failures.push(item && active.length > 1 ? `${item.name}: ${message}` : message);
      }
    }
    setError(failures.join("\n"));
    setFiles([]);
    setProgress(null);
  }

  const submitRef = useRef(submit);

  useEffect(() => {
    submitRef.current = submit;
  });

  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const pasted = clipboardFiles(event.clipboardData);
      if (!pasted.length) return;
      event.preventDefault();
      setMode("file");
      void submitRef.current(pasted);
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, []);

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-serif leading-tight tracking-tight whitespace-nowrap text-ink text-[clamp(1.05rem,5.4vw,3.75rem)]">
          Leave a file. Take a link.
        </h1>
        <p className="mt-4 max-w-3xl text-lg text-muted">
          It is deleted after {formatDuration(seconds)} unless you pick another time.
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
              {files.length === 0 ? "Drop files here" : files.length === 1 ? files[0].name : `${files.length} files`}
            </span>
            <span className="mt-2 text-sm text-muted">
              {files.length
                ? formatBytes(files.reduce((sum, item) => sum + item.size, 0))
                : `or choose from this device, or paste with Ctrl+V / ⌘V. Up to ${MAX_FILES} files, 3 GB each.`}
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

        {error ? <p className="mt-4 text-sm whitespace-pre-line text-danger">{error}</p> : null}
        {progress !== null ? (
          <div className="mt-4">
            <div className="h-1.5 overflow-hidden rounded-full bg-paper-deep">
              <div className="h-full bg-pine" style={{ width: `${progress}%` }} />
            </div>
            <p className="mt-2 text-sm break-all text-muted">
              {files.length > 1 ? `${current + 1} of ${files.length} · ${files[current].name} · ` : ""}
              {progress < 100 ? `Uploading ${progress}%` : "Storing the file"}
            </p>
          </div>
        ) : null}

      </section>

      {results.length ? (
        <Results items={results} now={now} />
      ) : (
        <div className="flex items-center gap-3 rounded-2xl bg-ink px-4 py-3">
          <code className="min-w-0 flex-1 truncate text-sm text-paper">{curlCommand}</code>
          <button
            type="button"
            aria-label="Copy curl command"
            title={copiedCurl ? "Copied" : "Copy curl command"}
            className="shrink-0 text-paper/80 transition hover:text-paper"
            onClick={() => void copyCurl()}
          >
            {copiedCurl ? <CheckIcon /> : <CopyIcon />}
          </button>
        </div>
      )}

      <section className="grid gap-6 sm:grid-cols-2">
        <article className={bot ? "" : "sm:col-span-2"}>
          <h2 className="font-serif text-2xl">On this desk</h2>
          {recent.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Uploads from this browser show up here until you clear the site data.</p>
          ) : (
            <ul className={`mt-3 grid gap-x-6 gap-y-2 ${bot ? "" : "sm:grid-cols-2"}`}>
              {recent.map((item) => (
                <li key={item.id} className="min-w-0 break-words">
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
        {bot ? (
          <article>
            <h2 className="font-serif text-2xl">Telegram</h2>
            <p className="mt-2 text-sm text-muted">
              Send a file to{" "}
              <a className="text-pine" href={`https://t.me/${bot}`}>
                @{bot}
              </a>
              . <code>/expire 12h</code> changes your default. A caption of <code>30m</code> covers one file.
            </p>
          </article>
        ) : null}
      </section>
    </div>
  );
}

function Results({ items, now }: { items: UploadData[]; now: number }) {
  const [removed, setRemoved] = useState<string[]>([]);
  const [copied, setCopied] = useState("");
  const live = items.filter((item) => !removed.includes(item.id));
  const merged = [
    ["Page", live.map((item) => item.url)],
    ["Direct", live.map((item) => item.download)],
    ["curl", live.map((item) => curlDownloadCommand(item.name, item.download))],
  ] as const;

  async function copy(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied((current) => (current === label ? "" : current)), 1500);
  }

  return (
    <div className="space-y-4">
      {items.length > 1 && live.length ? (
        <section className="space-y-3 rounded-3xl border border-line bg-card p-5">
          <h2 className="font-serif text-3xl">All {live.length} files</h2>
          {merged.map(([label, lines]) => (
            <Field
              key={label}
              label={label}
              value={lines.join("\n")}
              onCopy={() => void copy(label, lines.join("\n"))}
              copied={copied === label}
              wrap
            />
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
  const [copied, setCopied] = useState("");
  const [removed, setRemoved] = useState(false);
  const left = Date.parse(item.expires) - now;

  async function copy(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied((current) => (current === label ? "" : current)), 1500);
  }

  async function remove() {
    if (!item.delete_url) return;
    const response = await fetch(item.delete_url, { method: "DELETE" });
    if (!response.ok) {
      setCopied("Delete failed");
      return;
    }
    setRemoved(true);
    onRemoved();
  }

  return (
    <section className="rounded-3xl border border-line bg-card p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-serif text-3xl break-words">{removed ? "Deleted" : item.name}</h2>
          <p className="mt-1 text-sm text-muted">
            {formatBytes(item.size)} · {removed ? "Removed now" : `${formatRemaining(left)} left`}
          </p>
        </div>
        {removed ? null : (
          <div
            title="Scan to open on a phone"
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
              <button type="button" className="rounded-full border border-danger/50 px-4 py-2 text-sm text-danger" onClick={() => void remove()}>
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
      <div className="mt-1 flex items-center gap-2 rounded-xl bg-paper px-3 py-2">
        <code
          className={`min-w-0 flex-1 text-xs text-ink ${
            wrap ? "max-h-40 overflow-y-auto whitespace-pre-wrap break-all" : "truncate"
          }`}
        >
          {value}
        </code>
        <button
          type="button"
          aria-label={`Copy ${label}`}
          title={copied ? "Copied" : `Copy ${label}`}
          className="shrink-0 text-pine transition hover:text-pine-deep"
          onClick={onCopy}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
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

const MULTIPART_THRESHOLD = 90 * 1024 * 1024;

async function uploadChunked(file: File, expireSeconds: number, onProgress: (value: number) => void): Promise<UploadData> {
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

function uploadPart(id: string, uploadId: string, partNumber: number, blob: Blob, onBytes: (loaded: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `/api/v1/upload/multipart/${id}/part?upload_id=${encodeURIComponent(uploadId)}&part=${partNumber}`);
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

function formBody(expireSeconds: number, source: File | string): FormData {
  const body = new FormData();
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


function CopyIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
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
    : new File([file], `paste.${PASTE_EXTENSIONS[file.type] ?? "bin"}`, { type: file.type, lastModified: file.lastModified });
  const stamp = Math.floor(Date.now() / 1000);
  const dot = named.name.lastIndexOf(".");
  const stamped = dot > 0 ? `${named.name.slice(0, dot)}-${stamp}${named.name.slice(dot)}` : `${named.name}-${stamp}`;
  return new File([named], stamped, { type: named.type, lastModified: named.lastModified });
}

function clipboardFiles(data: DataTransfer | null): File[] {
  if (!data) return [];
  const found = data.files.length
    ? Array.from(data.files)
    : Array.from(data.items, (item) => (item.kind === "file" ? item.getAsFile() : null)).filter((file) => file !== null);
  return found.map(normalizePastedFile);
}

function pagePath(item: UploadData): string {
  const parsed = new URL(item.url);
  const token = item.delete_url ? new URL(item.delete_url).searchParams.get("token") : null;
  return `${parsed.pathname}${token ? `#t=${encodeURIComponent(token)}` : ""}`;
}
