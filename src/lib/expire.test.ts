import { describe, expect, it } from "vitest";
import { DEFAULT_EXPIRE_SECONDS, MAX_EXPIRE_SECONDS } from "./limits";
import { formatDuration, parseExpire } from "./expire";

const NOW = Date.parse("2026-11-24T12:00:00.000Z");

describe("parseExpire", () => {
  it("defaults empty input to 1 hour", () => {
    expect(DEFAULT_EXPIRE_SECONDS).toBe(60 * 60);
    expect(parseExpire(undefined, NOW)).toEqual({ seconds: DEFAULT_EXPIRE_SECONDS });
    expect(parseExpire("", NOW)).toEqual({ seconds: DEFAULT_EXPIRE_SECONDS });
    expect(parseExpire(" default ", NOW)).toEqual({ seconds: DEFAULT_EXPIRE_SECONDS });
  });

  it("accepts seconds and duration words", () => {
    expect(parseExpire(3600, NOW)).toEqual({ seconds: 3600 });
    expect(parseExpire("90", NOW)).toEqual({ seconds: 90 });
    expect(parseExpire("30m", NOW)).toEqual({ seconds: 1800 });
    expect(parseExpire("4 hours", NOW)).toEqual({ seconds: 14400 });
    expect(parseExpire("permanent")).toEqual({ seconds: -1 });
    expect(parseExpire("30d")).toEqual({ seconds: 2592000 });
    expect(parseExpire("2d", NOW)).toEqual({ seconds: 172800 });
  });

  it("accepts a future clock time", () => {
    expect(parseExpire("2026-11-24T16:00:00.000Z", NOW)).toEqual({ seconds: 14400 });
  });

  it("rejects short, long, and past times", () => {
    expect(parseExpire("30s", NOW)).toEqual({
      error: "Keep the file for at least 1 minute.",
    });
    expect(parseExpire("31d", NOW)).toEqual({
      error: "30 days is the longest a file can stay.",
    });
    expect(parseExpire("2026-11-24T11:00:00.000Z", NOW)).toEqual({
      error: "Keep the file for at least 1 minute.",
    });
    expect("error" in parseExpire(MAX_EXPIRE_SECONDS + 1, NOW)).toBe(true);
  });
});

describe("formatDuration", () => {
  it("prints mixed units", () => {
    expect(formatDuration(14400)).toBe("4h");
    expect(formatDuration(90000)).toBe("1d 1h");
  });
});
