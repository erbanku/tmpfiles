import type { AppEnv } from "./env";
import { NEVER } from "./lifetime";
import { secretsMatch } from "./secret";
import { ensureSchema } from "./store";

const main = "https://tmpfiles.erbanku.com";
const volt = "https://tmpfiles.voltbox.dev";
const day = 86400000;
const groups = ["Permanent", "1 month", "7 days", "Other"];
type Count = { bytes: number; files: number };
type Stats = Count & {
  soon: number;
  groups: Record<string, Count>;
  activity: Record<string, number>;
  partial: boolean;
};

function month(date: Date, offset = 0) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1),
  )
    .toISOString()
    .slice(0, 7);
}

async function collect(env: AppEnv, now: Date): Promise<Stats> {
  let bytes = 0,
    files = 0,
    cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ cursor, limit: 1000 });
    for (const object of page.objects) bytes += object.size;
    files += page.objects.length;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const rows = await env.DB.prepare(
    `SELECT CASE WHEN expires_at=? THEN 'Permanent'
    WHEN abs(expires_at-created_at-30*86400000)<60000 THEN '1 month'
    WHEN abs(expires_at-created_at-7*86400000)<60000 THEN '7 days' ELSE 'Other' END AS label,
    count(*) AS files, sum(size) AS bytes, sum(CASE WHEN expires_at BETWEEN ? AND ? THEN size ELSE 0 END) AS soon
    FROM files GROUP BY label`,
  )
    .bind(NEVER, +now, +now + 7 * day)
    .all<Count & { label: string; soon: number }>();
  const previous = month(now, -1);
  const activity = await env.DB.prepare(
    "SELECT uploads,downloads,automatic,manual,reclaimed FROM activity WHERE month=?",
  )
    .bind(previous)
    .first<Record<string, number>>();
  const first = await env.DB.prepare(
    "SELECT MIN(month) FROM activity",
  ).first<string>("MIN(month)");
  return {
    bytes,
    files,
    soon: rows.results.reduce((n, r) => n + r.soon, 0),
    groups: Object.fromEntries(rows.results.map((r) => [r.label, r])),
    activity: activity ?? {},
    partial: !first || first >= previous,
  };
}

export async function statsResponse(request: Request, env: AppEnv) {
  if (
    !env.REPORT_KEY ||
    !(await secretsMatch(
      request.headers.get("x-report-key") ?? "",
      env.REPORT_KEY,
    ))
  )
    return new Response(null, { status: 403 });
  return Response.json(await collect(env, new Date()), {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function monthly(env: AppEnv, now: Date) {
  if (
    env.PUBLIC_ORIGIN !== main ||
    now.getUTCDate() !== 1 ||
    now.getUTCHours() < 1
  )
    return;
  if (!env.MAIL || !env.REPORT_KEY)
    throw Error("Missing monthly report bindings");
  await ensureSchema(env);
  const key = month(now);
  const db = env.DB;
  const claim = await db
    .prepare(
      `INSERT INTO reports(month,sent) VALUES(?,?)
    ON CONFLICT(month) DO UPDATE SET sent=excluded.sent WHERE sent=0 OR sent>1 AND sent<?`,
    )
    .bind(key, +now, +now - 1800000)
    .run();
  if (!claim.meta.changes) return;
  const remote = await fetch(volt + "/api/internal/storage", {
    headers: { "x-report-key": env.REPORT_KEY },
    redirect: "error",
  });
  if (!remote.ok) throw Error("VoltBox storage unavailable");
  const stats = [await collect(env, now), await remote.json<Stats>()];
  const previous = await db
    .prepare("SELECT data FROM reports WHERE month=? AND sent=1")
    .bind(month(now, -1))
    .first<string>("data");
  const html = render(now, stats, previous ? JSON.parse(previous) : null);
  await db
    .prepare("UPDATE reports SET data=? WHERE month=?")
    .bind(JSON.stringify(stats), key)
    .run();
  await env.MAIL.send({
    from: { name: "tmpfiles", email: "tmpfiles@send.erbanku.com" },
    to: "erbanku@gmail.com",
    subject: "tmpfiles — Monthly storage report · " + key,
    html,
  });
  await db.prepare("UPDATE reports SET sent=1 WHERE month=?").bind(key).run();
}

function size(n: number) {
  if (!n) return "0 B";
  const i = Math.min(4, Math.floor(Math.log10(Math.abs(n)) / 3));
  return (
    (n / 1000 ** i).toLocaleString("en-US", { maximumFractionDigits: 2 }) +
    " " +
    ["B", "KB", "MB", "GB", "TB"][i]
  );
}
function table(rows: (string | number)[][]) {
  return (
    '<table width="100%" cellspacing="0" style="font-size:14px">' +
    rows
      .map(
        (row, i) =>
          "<tr>" +
          row
            .map(
              (v, j) =>
                `<td align="${j ? "right" : "left"}" style="padding:10px 1px;border-bottom:1px solid #e6e5df;color:${i ? "#20201e" : "#71716b"}">${v}</td>`,
            )
            .join("") +
          "</tr>",
      )
      .join("") +
    "</table>"
  );
}

export function render(
  now: Date,
  stats: Stats[],
  previous: Stats[] | null,
  sample = false,
) {
  const sum = (value: (s: Stats) => number) =>
    stats.reduce((n, s) => n + value(s), 0);
  const bytes = sum((s) => s.bytes),
    perm = sum((s) => s.groups.Permanent?.bytes ?? 0);
  const pct = bytes ? Math.min(100, Math.round((perm * 100) / bytes)) : 0;
  const date = (d: Date) =>
    d.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
      timeZone: "Asia/Shanghai",
    });
  const next = new Date(month(now, 1) + "-01T01:00:00Z");
  const rate = +now >= Date.parse("2027-03-15") ? 0.0185 : 0.015;
  const cost = (s: Stats, free: number) =>
    Math.max(0, Math.ceil(s.bytes / 1e9) - free) * rate;
  const usd = (n: number) => "$" + n.toFixed(2);
  const activity = ["uploads", "downloads", "automatic", "manual", "reclaimed"];
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">
  <style>@media(max-width:560px){.foot{display:block!important;text-align:left!important;padding-top:14px}td{font-size:12px!important}.card{padding:16px!important}}</style></head>
  <body style="background:#f2f1ed;margin:0;padding:16px 0;color:#20201e;font:15px/1.5 Arial,sans-serif">
  <div class="card" style="max-width:620px;margin:auto;background:white;border-radius:18px;padding:32px">
  <span style="float:right;color:#777;font-size:12px">${date(now)}${sample ? " · SAMPLE" : ""}</span>
  <b style="font-size:24px;letter-spacing:-1px">tmpfiles</b>
  <h2>Monthly storage report</h2>
  <div style="padding:22px;background:#20211e;color:white;border-radius:12px">Total storage across both buckets
  <div style="font-size:44px;font-weight:bold">${size(bytes)}</div>${sum((s) => s.files)} files · ${previous ? size(bytes - previous[0].bytes - previous[1].bytes) + " change since last month" : "First snapshot"}</div>
  <h3>Storage by bucket</h3>${table([["Bucket", "Storage", "Files", "Change"], ...stats.map((s, i) => [i ? "VoltBox" : "Main", size(s.bytes), s.files, previous ? size(s.bytes - previous[i].bytes) : "—"])])}
  <h3>Estimated R2 storage · ${usd(sum((s) => cost(s, 10)))} / month</h3>
  ${table([["Account", "Full free tier", "Free tier used elsewhere"], ...stats.map((s, i) => [i ? "VoltBox" : "Main", usd(cost(s, 10)), usd(cost(s, 0))])])}
  <p style="color:#666;font-size:12px">At today’s volume for a full month, assuming Standard storage at $${rate}/GB-month and up to 10 GB free per account. Excludes operations, Workers, D1 and taxes. Actual charges depend on daily usage and plan. <a href="https://developers.cloudflare.com/r2/pricing/">Pricing</a></p>
  <h3>Storage by lifetime</h3>
  <div style="background:#dddcd6;border-radius:6px"><div style="width:${pct}%;height:10px;background:#232421;border-radius:6px"></div></div>
  <p>Permanent ${pct}% · Temporary ${bytes ? 100 - pct : 0}%</p>
  ${table([["Lifetime", "Files", "Storage"], ...groups.map((g) => [g, sum((s) => s.groups[g]?.files ?? 0), size(sum((s) => s.groups[g]?.bytes ?? 0))])])}
  <h3>${new Date(month(now, -1) + "-01").toLocaleString("en-US", { month: "long", timeZone: "UTC" })} activity${stats.some((s) => s.partial) ? " (partial history)" : ""}</h3>
  ${table(
    activity.map((a, i) => {
      const n = sum((s) => s.activity[a] ?? 0);
      return [
        [
          "Uploads",
          "Downloads",
          "Automatic deletions",
          "Manual deletions",
          "Storage reclaimed",
        ][i],
        i === 4 ? size(n) : n,
      ];
    }),
  )}
  <p style="background:#f5f5f1;border-radius:10px;padding:16px"><b>${size(sum((s) => s.soon))}</b> scheduled to expire in the next 7 days.</p>
  <table width="100%"><tr><td class="foot" style="white-space:nowrap">${[main, volt].map((url, i) => `<a href="${url}/" style="display:inline-block;background:${i ? "#eeeee9" : "#21221e"};color:${i ? "#21221e" : "white"};padding:10px 15px;border-radius:22px;text-decoration:none;font-size:13px">Open ${i ? "VoltBox" : "Main"}</a>`).join(" &nbsp; ")}</td>
  <td class="foot" align="right" style="font-size:11px;color:#73736c">${sample ? "Sample data · " : ""}${date(now)} at ${now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Shanghai" })} Beijing time<br>Next report scheduled for ${date(next)}</td></tr></table></div></body></html>`;
}
