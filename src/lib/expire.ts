import {
  DEFAULT_EXPIRE_SECONDS,
  MAX_EXPIRE_SECONDS,
  MIN_EXPIRE_SECONDS,
} from "./limits";

const UNITS: Record<string, number> = {
  s: 1,
  sec: 1,
  secs: 1,
  second: 1,
  seconds: 1,
  m: 60,
  min: 60,
  mins: 60,
  minute: 60,
  minutes: 60,
  h: 3600,
  hr: 3600,
  hrs: 3600,
  hour: 3600,
  hours: 3600,
  d: 86400,
  day: 86400,
  days: 86400,
};

export type ExpireResult = { seconds: number } | { error: string };

export function parseExpire(input: unknown, now = Date.now()): ExpireResult {
  if (input === undefined || input === null) {
    return { seconds: DEFAULT_EXPIRE_SECONDS };
  }

  if (typeof input === "number") {
    return clampSeconds(input);
  }

  const raw = String(input).trim();
  if (raw === "" || raw.toLowerCase() === "default") {
    return { seconds: DEFAULT_EXPIRE_SECONDS };
  }

  const compact = raw.toLowerCase().replace(/\s+/g, "");
  if (compact === "permanent" || compact === "never") return { seconds: -1 };
  if (/^\d+$/.test(compact)) {
    return clampSeconds(Number(compact));
  }

  const relative = /^(\d+)([a-z]+)$/.exec(compact);
  if (relative) {
    const unit = UNITS[relative[2]];
    if (!unit) {
      return { error: "Use seconds, minutes, hours, or days." };
    }
    return clampSeconds(Number(relative[1]) * unit);
  }

  const stamp = Date.parse(raw);
  if (!Number.isNaN(stamp)) {
    return clampSeconds(Math.floor((stamp - now) / 1000));
  }

  return { error: "Use a duration like 4h or 30m, or a clock time." };
}

function clampSeconds(seconds: number): ExpireResult {
  if (!Number.isFinite(seconds) || seconds < MIN_EXPIRE_SECONDS) {
    return { error: "Keep the file for at least 1 minute." };
  }
  if (seconds > MAX_EXPIRE_SECONDS) {
    return { error: "30 days is the longest a file can stay." };
  }
  return { seconds: Math.floor(seconds) };
}

export function formatDuration(seconds: number): string {
  if (seconds === -1) return "Permanent";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (!parts.length) parts.push(`${seconds}s`);
  return parts.join(" ");
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${secs}s`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

export function lifetimeSlug(seconds: number): string {
  if (seconds === -1) return "permanent";
  if (seconds % 86400 === 0) return seconds / 86400 + "d";
  if (seconds % 3600 === 0) return seconds / 3600 + "h";
  if (seconds % 60 === 0) return seconds / 60 + "m";
  return seconds + "s";
}
