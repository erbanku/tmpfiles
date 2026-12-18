# Changelogs for tmpfiles
> Created and Maintained by @erbanku and fellow AI agents

## 12/18/2026

- Home page is wider so "Leave a file. Take a link." stays on one line.
- Default lifetime is 15 minutes, and the lifetime row starts with a 15 min preset.
- A successful upload shows a curl command that saves the file under its original name.

## 11/24/2026

- Temporary file host with a 4 hour default lifetime and a manual duration or clock time.
- Web upload, link import, direct download, delete token, and a tmpfiles-compatible upload API.
- Telegram bot webhook that stores a file and replies with the link.
- Cloudflare Worker, D1, and R2, served at tmpfiles.erbanku.com.
- Redeployed Worker (version `d096a361-5651-487e-82b1-2d6dd453150e`); set `TELEGRAM_BOT_TOKEN` and a generated `TELEGRAM_WEBHOOK_SECRET`; webhook registered for @thetmpfilesbot.
- Fixed Telegram delivery: trim webhook secret header, `PUBLIC_ORIGIN` for links, `pnpm telegram:sync`, custom-domain webhook only, `workers_dev` disabled.
