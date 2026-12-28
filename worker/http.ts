import { MAX_BYTES } from "../src/lib/limits";
import { asciiFilename, fileExtension } from "../src/lib/name";
import type { FileRow } from "./env";

export function originOf(request: Request): string {
  return new URL(request.url).origin;
}

export function fileUrls(origin: string, row: Pick<FileRow, "id" | "name">, deleteToken?: string) {
  const download = `${origin}/d/${row.id}`;
  return {
    url: `${origin}/${row.id}`,
    download: download + fileExtension(row.name),
    short_download: download,
    delete_url: deleteToken ? `${origin}/api/v1/files/${row.id}?token=${encodeURIComponent(deleteToken)}` : undefined,
  };
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function error(message: string, status: number): Response {
  return json({ status: "error", error: message }, status);
}

export function clientIp(request: Request): string {
  return request.headers.get("cf-connecting-ip") ?? "unknown";
}

const INLINE =
  /^(image\/(?!svg)|audio\/|video\/|application\/pdf|text\/plain)/i;

export function contentDisposition(name: string, contentType: string): string {
  const kind = INLINE.test(contentType) ? "inline" : "attachment";
  const ascii = asciiFilename(name);
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }
  if (host.includes(":")) {
    return host === "::1" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:");
  }
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const parts = match.slice(1).map(Number);
  if (parts.some((part) => part > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export async function readPublicUrl(raw: string): Promise<Response> {
  let current = raw;
  for (let hop = 0; hop < 3; hop += 1) {
    let url: URL;
    try {
      url = new URL(current);
    } catch {
      throw new Error("That link is not a valid URL.");
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new Error("Only http and https links can be stored.");
    }
    if (isPrivateHost(url.hostname)) {
      throw new Error("That link points at a private address.");
    }
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20_000) });
    if (response.status >= 300 && response.status < 400) {
      const next = response.headers.get("location");
      if (!next) throw new Error("The link redirected without a destination.");
      current = new URL(next, url).toString();
      continue;
    }
    if (!response.ok || !response.body) {
      throw new Error("The link did not return a file.");
    }
    const declared = Number(response.headers.get("content-length") ?? "0");
    if (declared > MAX_BYTES) throw new Error("Files must be 3 GB or smaller.");
    return response;
  }
  throw new Error("The link redirected too many times.");
}

export async function bodyWithLength(
  body: ReadableStream<Uint8Array>,
  declared: number,
  maxBytes = MAX_BYTES,
): Promise<{ body: ReadableStream | ArrayBuffer; size: number }> {
  if (declared > maxBytes) throw new Error("Files must be 3 GB or smaller.");
  if (declared > 0) {
    const fixed = new FixedLengthStream(declared);
    const piping = body.pipeTo(fixed.writable);
    piping.catch(() => undefined);
    return { body: fixed.readable, size: declared };
  }
  let received = 0;
  const counting = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      if (received > maxBytes) {
        controller.error(new Error("Files must be 3 GB or smaller."));
        return;
      }
      controller.enqueue(chunk);
    },
  });
  return { body: body.pipeThrough(counting), size: 0 };
}

export function isCli(request: Request): boolean {
  return /^(curl|wget|httpie|aria2)/i.test(request.headers.get("user-agent") ?? "");
}

// Ignore unsupported range units and multipart requests, reject unsatisfiable ranges.
export function byteRange(header: string | undefined, size: number) {
  const match = header?.match(/^bytes=(\d*)-(\d*)$/i);
  if (!match || (!match[1] && !match[2])) return undefined;
  const offset = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return offset > end ? null : { offset, length: end - offset + 1 };
}
