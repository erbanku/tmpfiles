// Keep the existing indexed NOT NULL timestamp and range-based cleanup.
export const NEVER = Number.MAX_SAFE_INTEGER;
export function expiry(seconds: number, createdAt = Date.now()) {
  return seconds === -1 ? NEVER : createdAt + seconds * 1000;
}
export function isoExpiry(value: number) {
  return value === NEVER ? null : new Date(value).toISOString();
}

export function utcPath(id: string) {
  if (!/^\d{13}$/.test(id)) return id;
  const iso = new Date(Number(id)).toISOString();
  return iso.slice(0, 10).replaceAll("-", "") + "/" + iso.slice(11, 19).replaceAll(":", "");
}

export function utcSecond(date: string, time: string) {
  if (!/^\d{8}$/.test(date) || !/^\d{6}$/.test(time)) return null;
  const stamp = Date.parse(
    date.replace(/(....)(..)(..)/, "$1-$2-$3") + "T" + time.replace(/(..)(..)(..)/, "$1:$2:$3") + "Z",
  );
  return Number.isFinite(stamp) && utcPath(String(stamp)) === date + "/" + time ? stamp / 1000 : null;
}
