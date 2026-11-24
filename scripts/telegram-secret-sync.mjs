import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const token = process.env.TELEGRAM_BOT_TOKEN;
const origin = process.env.PUBLIC_ORIGIN ?? "https://tmpfiles.erbanku.com";
if (!token) {
  console.error("Set TELEGRAM_BOT_TOKEN.");
  process.exit(1);
}

const secret = randomBytes(32).toString("hex");
const wranglerBin = join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const put = spawnSync(process.execPath, [wranglerBin, "secret", "put", "TELEGRAM_WEBHOOK_SECRET"], {
  input: secret,
  encoding: "utf8",
  cwd: root,
});
if (put.status !== 0) {
  const detail = (put.stderr || put.stdout || "").trim() || "wrangler secret put failed";
  console.error(detail);
  process.exit(put.status ?? 1);
}

process.env.TELEGRAM_WEBHOOK_SECRET = secret;
const setup = spawnSync(process.execPath, ["scripts/telegram-setup.mjs"], {
  env: { ...process.env, PUBLIC_ORIGIN: origin },
  encoding: "utf8",
  cwd: root,
});
if (setup.status !== 0) {
  console.error(setup.stderr || setup.stdout);
  process.exit(setup.status ?? 1);
}
console.log(setup.stdout.trim());
console.log(`Webhook origin: ${origin}`);