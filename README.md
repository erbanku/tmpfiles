# tmpfiles

Temporary file host for [tmpfiles.erbanku.com](https://tmpfiles.erbanku.com). Files expire after 1 hour unless you set another time, from 1 minute to 30 days.

## Run

```sh
pnpm install
pnpm dev
```

Open http://127.0.0.1:8791

```sh
pnpm test
pnpm deploy
```

Telegram starts after both secrets exist on the Worker:

```sh
pnpm wrangler secret put TELEGRAM_BOT_TOKEN
TELEGRAM_BOT_TOKEN=... pnpm telegram:sync
```

`pnpm telegram:sync` generates `TELEGRAM_WEBHOOK_SECRET` without a trailing newline, uploads it, and registers `https://tmpfiles.erbanku.com/telegram/webhook`.

Copy `.dev.vars.example` to `.dev.vars` for local bot tests. Do not commit `.dev.vars`.

Bookmark /7d, /30d, /permanent or a duration such as /90m.
For public permanent uploads use expire=permanent or /expire permanent on Telegram. Keep the deletion URL.

Both Workers use REPORT_KEY for private aggregate statistics. Main runs the monthly
report on the existing quarter-hour cron from 01:00 UTC on day 1. The MAIL binding
sends one combined report. D1 activity counters and report snapshots initialize
automatically. R2 estimates assume Standard storage and show free-tier scenarios.

New uploads use random 64-bit IDs. Preview at /{id} and download at /d/{id}
or /d/{id}/{filename}. Legacy numeric and UTC download URLs remain supported.
Object keys use UTC YYYY/MM/DD/{id}_{name}, independent of lifetime.
Anyone with a link can POST JSON {"expire":"7d"} to /api/v1/files/{id}/extend.
The update only succeeds on active files when it extends the existing expiry.
The delete token is still required for deletion.

The homepage and /docs include agent setup prompts, also available at /agents.md with a copy button and at /agents.txt as plain text.
Use local or LAN transfer first. The fallback uses permanent links for files up to
3 GB each. Treat links as public and keep deletion tokens out of receiver prompts.
Anonymize filename is off by default and remembered per browser. It changes
only the filename. For raw uploads use ?anonymize=1 or add -F anonymize=1 to form uploads.

## ShareX and Apple Shortcuts

The homepage and /docs#integrations offer host-specific downloads under /ShareX/
and /Shortcuts/. Both use permanent form uploads, with the direct download URL as
the result. Use the website above 90 MB for automatic chunking. The client query
selects only the ShareX/ or Shortcuts/ prefix before the usual UTC date path.
It is an organizational label, not proof of client identity.

To rebuild the checked-in downloads on macOS, install Cherri 3 and run
`node scripts/build-clients.mjs`. Set CHERRI to a compiler path if needed.
The script compiles scripts/upload.cherri locally and signs each shortcut
using Apple's shortcuts sign --mode anyone. Regular builds use the signed files.
