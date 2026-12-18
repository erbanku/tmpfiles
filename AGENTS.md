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

## Routes

- `POST /api/v1/upload` multipart `file` or `url`, optional `expire`
- `GET /api/v1/files/:id`
- `DELETE /api/v1/files/:id?token=`
- `GET /dl/:id/:name` file bytes
- `POST /telegram/webhook`
- SPA pages `/`, `/docs`, `/terms`, `/:id/:name`

## Last updated

12/18/2026
