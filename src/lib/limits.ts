export const DEFAULT_EXPIRE_SECONDS = 15 * 60;
export const MIN_EXPIRE_SECONDS = 60;
export const MAX_EXPIRE_SECONDS = 7 * 24 * 60 * 60;
export const MAX_BYTES = 1024 * 1024 * 1024;
export const TELEGRAM_MAX_BYTES = 20 * 1024 * 1024;
export const UPLOADS_PER_HOUR = 60;

export const PRESETS = [
  { label: "15 min", seconds: DEFAULT_EXPIRE_SECONDS },
  { label: "30 min", seconds: 30 * 60 },
  { label: "1 hour", seconds: 60 * 60 },
  { label: "4 hours", seconds: 4 * 60 * 60 },
  { label: "12 hours", seconds: 12 * 60 * 60 },
  { label: "1 day", seconds: 24 * 60 * 60 },
  { label: "2 days", seconds: 2 * 24 * 60 * 60 },
  { label: "7 days", seconds: MAX_EXPIRE_SECONDS },
] as const;
