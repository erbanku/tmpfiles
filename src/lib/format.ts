import { DEFAULT_EXPIRE_SECONDS } from "./limits";
import type { Format } from "./text";

export function curlUploadCommand(origin: string, lifetime: string | number, anonymize: boolean, format?: Format): string {
  const endpoint = format ? `${origin}/api/v1/upload/raw/note.${format}` : origin;
  const url = /^[\w:/.-]+$/.test(endpoint) ? endpoint : shellSingleQuote(endpoint);
  const expiry = lifetime === DEFAULT_EXPIRE_SECONDS ? "" : ` --url-query ${shellSingleQuote(`expire=${lifetime}`)}`;
  const privacy = anonymize ? " --url-query anonymize=1" : "";
  const content = format ? ` -d "your text content"` : " -T ";
  return `curl ${url}${expiry}${privacy}${content}`;
}

export function curlDownloadCommand(name: string, url: string): string {
  return `curl -fsSL -o ${shellSingleQuote(name)} ${shellSingleQuote(url)}`;
}

function shellSingleQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

export function formatBytes(size: number): string {
  if (!Number.isFinite(size) || size <= 0) return "Unknown size";
  if (size < 1024) return `${size} B`;
  const units = ["KB", "MB", "GB"];
  let value = size / 1024;
  let index = 0;
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024;
    index += 1;
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`;
}

export function formatWhen(ms: number, lang?: string): string {
  return new Intl.DateTimeFormat(lang, {
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date(ms));
}
