# AGENTS.md

## What this is

Temporary file host. Default lifetime is 15 minutes (`900` seconds). Callers can set 60 to 604800 seconds, or a duration such as `30m`, `12h`, or `2d`. The home page offers a 15 minute preset and selects it on load. A successful upload shows `curl -fsSL -o '<name>' '<download url>'`.

## Runtime

- Worker entry: `worker/index.ts`
- UI: Vite + React in `src/`, dev server port `8791`
- D1 binding `DB`, database `tmpfiles`, id `7d0d0473-2532-458f-8f93-4de07611d463`
- R2 binding `BUCKET`, bucket `tmpfiles`
- Account `36cc5642d2d603e7486c6345407d2550` (Cloudflare 1 - Main)
- Custom domain `tmpfiles.erbanku.com`
- Cron `*/15 * * * *` deletes expired objects
- Secrets, not in git: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`
- Telegram webhook: `https://tmpfiles.erbanku.com/telegram/webhook`; `PUBLIC_ORIGIN` in `wrangler.jsonc` matches that host; `workers_dev` is off
- `pnpm telegram:sync` uploads a clean webhook secret and calls `scripts/telegram-setup.mjs`
- `pnpm cf-typegen` regenerates `worker-configuration.d.ts` after binding changes. That file is gitignored.

## Second deployment (Cloudflare 2 - Work)

- Account `ef0cf0444da02f9c13301f843273c25e`, custom domain `tmpfiles.voltbox.dev`, D1 id `fd87a949-d5de-4474-a4fd-1d797f105f00`, R2 bucket `tmpfiles`. No Telegram secrets there; the bot webhook stays on erbanku.com.
- The vite-plugin flattened config (`dist/tmpfiles/wrangler.json`) drops the `env.work` block in `wrangler.jsonc`, so `wrangler deploy --env work` silently deploys Main settings. Do not use it.
- `pnpm deploy:work` builds then runs `scripts/deploy-work.mjs`, which merges the work overrides into the flattened config and deploys it. `pnpm deploy` is Main only; `pnpm deploy:all` does both. Keep the overrides in `scripts/deploy-work.mjs` in sync with `env.work` in `wrangler.jsonc`.

## Routes

- `POST /api/v1/upload` multipart `file` or `url`, optional `expire`; file field may have any name, fields are case-insensitive; non-multipart POST falls through to raw upload
- `PUT /api/v1/upload[/:name]` and `POST /api/v1/upload/raw[/:name]` raw body upload (`curl -T`); name from path, `?name=`, or `x-file-name`; expire via `?expire=`
- `POST /api/v1/upload/multipart/start|part|complete|abort` chunked upload in `worker/multipart.ts` for files over the ~100 MB Cloudflare edge request limit; part size 32 MB, max file 1 GB
- `GET /api/v1/files/:id`
- `DELETE /api/v1/files/:id?token=`
- `GET /dl/:id/:name` file bytes
- `POST /telegram/webhook`

Cloudflare edge caps each request body at 100 MB, so files above ~90 MB must use the multipart routes; the web UI switches automatically.

CLI behavior: curl/wget user agents get a plain-text reply (json with `accept: application/json` or `?json`) and a 2 hour default expiry when `expire` is missing; everything else defaults to 15 minutes. See `isCli`/`expireFor` in `worker/http.ts` and the negotiation in `stored` in `worker/index.ts`.
- SPA pages `/`, `/docs`, `/terms`, `/:id/:name`

## Last updated

12/18/2026
