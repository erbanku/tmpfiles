export const DEFAULT_EXPIRE_SECONDS = 60 * 60;
export const MIN_EXPIRE_SECONDS = 60;
export const MAX_EXPIRE_SECONDS = 30 * 24 * 60 * 60;
export const MAX_BYTES = 3 * 1024 * 1024 * 1024;
export const MAX_FILES = 20;
export const TELEGRAM_MAX_BYTES = 20 * 1024 * 1024;
export const UPLOADS_PER_HOUR = 60;

export const PRESETS = [
  { label: "1 hour", seconds: DEFAULT_EXPIRE_SECONDS },
  { label: "1 day", seconds: 86400 },
  { label: "7 days", seconds: 604800 },
  { label: "1 month", seconds: MAX_EXPIRE_SECONDS },
  { label: "Permanent", seconds: -1 },
] as const;
