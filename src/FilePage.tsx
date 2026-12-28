import { mediaType } from "./lib/media";
import { DeleteFile } from "./DeleteFile";
import { SharedText } from "./TextShare";
import { textFormat, PREVIEW_BYTES } from "./lib/text";
import { CopyButton } from "./Copy";
import { useLanguage } from "./i18n";
import { useEffect, useState } from "react";
import { PRESETS } from "./lib/limits";
import { receiverPrompt } from "./lib/transfer";
import { formatRemaining, parseExpire } from "./lib/expire";
import { formatBytes, formatWhen } from "./lib/format";

type FileData = {
  id: string;
  name: string;
  size: number;
  content_type: string;
  created_at: string;
  expires_at: string | null;
  downloads: number;
  download: string;
};

type LoadState = { kind: "loading" } | { kind: "missing"; message: string } | { kind: "ready"; file: FileData };

export function FilePage({ id }: { id: string }) {
  const { lang, t, duration: durationText } = useLanguage();
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [now, setNow] = useState(Date.now());
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [duration, setDuration] = useState("604800");
  const [custom, setCustom] = useState("12h");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [token] = useState(() => new URLSearchParams(location.hash.slice(1)).get("t") || history.state?.deleteToken);
  useEffect(() => {
    const params = new URLSearchParams(location.hash.slice(1));
    if (!params.has("t")) return;
    params.delete("t");
    const url = new URL(location.href);
    url.hash = params.toString();
    history.replaceState({ ...history.state, deleteToken: token }, "", url);
  }, [token]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setState({ kind: "loading" });
    void fetch(`/api/v1/files/${encodeURIComponent(id)}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = (await response.json()) as { error?: string; data?: FileData };
        if (!response.ok || !payload.data) {
          setState({ kind: "missing", message: payload.error || "That file is already gone." });
          return;
        }
        setState({ kind: "ready", file: payload.data });
      })
      .catch((cause: unknown) => {
        if (cause instanceof DOMException && cause.name === "AbortError") return;
        setState({ kind: "missing", message: "The file details did not load." });
      });
    return () => controller.abort();
  }, [id]);

  if (state.kind === "loading") {
    return <p className="text-muted">{t("Looking up the file.")}</p>;
  }
  if (state.kind === "missing") {
    return (
      <section>
        <h1 className="font-serif text-5xl">{t("Gone")}</h1>
        <p className="mt-3 text-muted">{t(state.message)}</p>
      </section>
    );
  }

  const file = state.file;
  const expires = file.expires_at ? Date.parse(file.expires_at) : Infinity;
  const left = expires - now;
  const media = mediaType(file.name, file.content_type);
  const format = !media && textFormat(file.name, file.content_type);

  const value = duration === "custom" ? custom : duration;
  const parsed = parseExpire(value, now);
  const canExtend =
    value.trim() && "seconds" in parsed && (parsed.seconds === -1 || now + parsed.seconds * 1000 > expires);

  async function extend() {
    if (!canExtend || saving) return;
    setSaving(true);
    try {
      const response = await fetch("/api/v1/files/" + file.id + "/extend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expire: value }),
      });
      const payload = (await response.json()) as { error?: string; data: { expires_at: string | null } };
      if (!response.ok) return setNotice(payload.error || "Could not extend this file.");
      setState({ kind: "ready", file: { ...file, expires_at: payload.data.expires_at } });
      setEditing(false);
      setNotice("Your link is valid for longer.");
      try {
        const recent = JSON.parse(localStorage.getItem("tmpfiles.recent") || "[]");
        localStorage.setItem(
          "tmpfiles.recent",
          JSON.stringify(
            recent.map((entry: { id: string }) =>
              entry.id === file.id ? { ...entry, expires: payload.data.expires_at } : entry,
            ),
          ),
        );
      } catch {
        /* Local history may be disabled. */
      }
    } catch {
      setNotice("Could not extend this file. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!token) return;
    const response = await fetch(`/api/v1/files/${file.id}?token=${encodeURIComponent(token)}`, {
      method: "DELETE",
    });
    const payload = (await response.json()) as { error?: string };
    if (!response.ok) {
      setNotice(payload.error || "Delete failed.");
      return;
    }
    setState({ kind: "missing", message: "You deleted this file." });
  }

  return (
    <section>
      <p className="text-xs tracking-[0.16em] text-brass uppercase">{t("Shared file")}</p>
      <h1 className="mt-2 font-serif text-4xl break-words text-ink sm:text-5xl">{file.name}</h1>
      <p className="mt-3 text-muted">
        {formatBytes(file.size)} · {file.content_type} · {file.downloads} {t("downloads")}
      </p>
      {media && left > 0 && (
        failed ? (
          <p className="my-4 text-muted">{t("Preview unavailable. Download the original file to view it.")}</p>
        ) : media.startsWith("audio/") ? (
          <audio className="mt-5 w-full" controls preload="metadata" src={file.download} onError={() => setFailed(true)} />
        ) : (
          <video className="mt-5 max-h-[60vh] w-full rounded-xl bg-black" controls playsInline preload="metadata"
            src={file.download} onError={() => setFailed(true)} />
        )
      )}
      {format &&
        left > 0 &&
        (file.size <= PREVIEW_BYTES ? (
          <SharedText id={file.id} format={format} />
        ) : (
          <p className="my-4 text-muted">{t("Preview unavailable. Download the original file to view it.")}</p>
        ))}
      <p className="mt-6 font-serif text-3xl text-ink">
        {!file.expires_at ? t("Permanent") : left > 0 ? durationText(formatRemaining(left)) : t("Expired")}
      </p>
      <p className="text-sm text-muted">
        {file.expires_at ? t("Deletes {time}", { time: formatWhen(expires, lang) }) : t("Never expires")}
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <a className="file-action file-action-primary" href={media ? file.download + "?download" : file.download} download={file.name}>
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
          </svg>
          {t("Download")}
        </a>
        <CopyButton label="Copy direct link" value={file.download} />
        {(format || media) && <CopyButton label="Copy page link" value={window.location.origin + "/" + file.id} />}
        <CopyButton label="Copy receiver prompt" value={receiverPrompt([file], lang)} />
        {file.expires_at && left > 0 && (
          <button
            className="file-action"
            aria-expanded={editing}
            onClick={() => {
              setEditing(!editing);
              setNotice("");
              const next = PRESETS.find((p) => p.seconds * 1000 > left);
              setDuration(next ? String(next.seconds) : "custom");
            }}
          >
            <svg
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            {t("Extend lifetime")}
          </button>
        )}
        {token && <DeleteFile name={file.name} remove={remove} />}
      </div>
      {editing && left > 0 && (
        <section className="mt-4 max-w-2xl rounded-2xl border border-line bg-card p-4">
          <p className="mb-3 text-sm text-muted">
            {t("Choose how much longer to keep the file. Your link stays the same.")}
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              ...PRESETS.map((p) => ({ label: p.label, value: p.seconds === -1 ? "permanent" : String(p.seconds) })),
              { label: "Custom", value: "custom" },
            ].map((p) => (
              <button
                key={p.value}
                disabled={Number(p.value) * 1000 <= left || saving}
                aria-pressed={duration === p.value}
                className="cursor-pointer rounded-full bg-paper-deep px-3 py-1.5 text-sm enabled:hover:ring-1 enabled:hover:ring-pine/50 disabled:cursor-not-allowed aria-pressed:bg-ink aria-pressed:text-paper disabled:opacity-40"
                onClick={() => setDuration(p.value)}
              >
                {t(p.label)}
              </button>
            ))}
          </div>
          {duration === "custom" && (
            <input
              aria-label={t("Custom lifetime")}
              className="mt-3 rounded-xl border border-line bg-paper px-3 py-2"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder={t("12h or 14d")}
            />
          )}
          <p className="my-3 text-sm">
            {!canExtend || "error" in parsed
              ? t("Choose a longer lifetime, up to 30 days, or permanent.")
              : parsed.seconds === -1
                ? t("Never expires. This cannot be shortened.")
                : t("New expiry {time}", { time: formatWhen(now + parsed.seconds * 1000, lang) })}
          </p>
          <button
            disabled={!canExtend || saving}
            className="file-action file-action-primary disabled:opacity-40"
            onClick={() => void extend()}
          >
            {saving ? t("Saving…") : t("Confirm extension")}
          </button>
        </section>
      )}
      {notice ? (
        <p role="status" className="mt-3 text-sm text-muted">
          {t(notice)}
        </p>
      ) : null}
    </section>
  );
}
