// Generates a merged wrangler config for the "work" env (Cloudflare 2 - Work)
// from the vite-plugin flattened config, then deploys it.
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const base = JSON.parse(readFileSync("dist/tmpfiles/wrangler.json", "utf8"));

// The env overrides live in the original wrangler.jsonc; keep them in sync here.
base.account_id = "ef0cf0444da02f9c13301f843273c25e";
base.send_email = [];
base.vars = { ...base.vars, PUBLIC_ORIGIN: "https://tmpfiles.voltbox.dev" };
base.routes = ["tmp.voltbox.dev", "tmpfiles.voltbox.dev"].map(pattern => ({pattern, custom_domain: true}));
base.d1_databases = base.d1_databases.map((db) =>
  db.binding === "DB"
    ? { ...db, database_id: "fd87a949-d5de-4474-a4fd-1d797f105f00" }
    : db,
);

const out = "dist/tmpfiles/wrangler.work.json";
writeFileSync(out, JSON.stringify(base, null, 2));
execSync(`pnpm exec wrangler deploy --config ${out}`, { stdio: "inherit", shell: "/bin/zsh" });
