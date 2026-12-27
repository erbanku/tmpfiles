import { expect, it, vi } from "vitest";
import { monthly, render } from "../../worker/report";
import { expiry, isoExpiry } from "../../worker/lifetime";
import type { AppEnv } from "../../worker/env";
it("keeps permanent files out of the cleanup range", () => {
  expect(expiry(-1)).toBeGreaterThan(Date.now() + 2592000000);
  expect(isoExpiry(expiry(-1))).toBeNull();
});
it("renders two accounts with separate allowances and rolls over December", () => {
  const item = {
    bytes: 11000000000,
    files: 1,
    groups: {},
    activity: {},
    soon: 0,
    partial: true,
  };
  const html = render(new Date("2027-12-01T01:00Z"), [item, item], null);
  for (const value of [
    "January 1, 2028",
    "Open VoltBox",
    "Open Main",
    "$0.04 / month",
    "09:00",
    "partial history",
  ])
    expect(html).toContain(value);
  expect(html).not.toMatch(/NaN|Sample data/);
});
it("sends once per month only from Main", async () => {
  const send = vi.fn(),
    run = vi
      .fn()
      .mockResolvedValueOnce({ meta: { changes: 1 } })
      .mockResolvedValue({ meta: { changes: 0 } });
  const db = {
    batch: async () => [],
    prepare: () => ({
      bind: () => ({
        run,
        first: async () => null,
        all: async () => ({ results: [] }),
      }),
      first: async () => null,
    }),
  };
  const env = {
    PUBLIC_ORIGIN: "https://tmpfiles.erbanku.com",
    REPORT_KEY: "test",
    MAIL: { send },
    DB: db,
    BUCKET: { list: async () => ({ objects: [] }) },
  } as unknown as AppEnv;
  vi.stubGlobal("fetch", async () =>
    Response.json({
      bytes: 0,
      files: 0,
      groups: {},
      activity: {},
      soon: 0,
      partial: true,
    }),
  );
  try {
    const now = new Date("2027-01-01T01:00Z");
    await monthly(
      { ...env, PUBLIC_ORIGIN: "https://tmpfiles.voltbox.dev" },
      now,
    );
    await monthly(env, new Date("2027-01-01T00:45Z"));
    expect(send).not.toHaveBeenCalled();
    await monthly(env, now);
    await monthly(env, now);
    expect(send).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
  }
});
