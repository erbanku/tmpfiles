import { useEffect, useState } from "react";
import { formatRemaining } from "./lib/expire";
import { formatBytes, formatWhen } from "./lib/format";

type FileData = {
  id: string;
  name: string;
  size: number;
  content_type: string;
  created_at: string;
  expires_at: string;
  downloads: number;
  download: string;
};

type LoadState =
  | { kind: "loading" }
  | { kind: "missing"; message: string }
  | { kind: "ready"; file: FileData };

export function FilePage({ id }: { id: string; name: string }) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });
  const [now, setNow] = useState(Date.now());
  const [notice, setNotice] = useState("");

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
    return <p className="text-muted">Looking up the file.</p>;
  }
  if (state.kind === "missing") {
    return (
      <section>
        <h1 className="font-serif text-5xl">Gone</h1>
        <p className="mt-3 text-muted">{state.message}</p>
      </section>
    );
  }

  const file = state.file;
  const expires = Date.parse(file.expires_at);
  const left = expires - now;
  const token = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("t");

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
      <p className="text-xs tracking-[0.16em] text-brass uppercase">Temporary file</p>
      <h1 className="mt-2 font-serif text-4xl break-words text-ink sm:text-5xl">{file.name}</h1>
      <p className="mt-3 text-muted">
        {formatBytes(file.size)} · {file.content_type} · {file.downloads} downloads
      </p>
      <p className="mt-6 font-serif text-3xl text-ink">{left > 0 ? formatRemaining(left) : "Expired"}</p>
      <p className="text-sm text-muted">Deletes {formatWhen(expires)}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <a className="rounded-full bg-pine px-5 py-2.5 text-sm text-paper no-underline" href={file.download}>
          Download
        </a>
        <button
          type="button"
          className="rounded-full border border-line px-5 py-2.5 text-sm"
          onClick={() => void navigator.clipboard.writeText(file.download)}
        >
          Copy direct link
        </button>
        {token ? (
          <button type="button" className="rounded-full border border-line px-5 py-2.5 text-sm" onClick={() => void remove()}>
            Delete now
          </button>
        ) : null}
      </div>
      {notice ? <p className="mt-3 text-sm text-danger">{notice}</p> : null}
    </section>
  );
}
