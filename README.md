# tmpfiles

Temporary file host for [tmpfiles.erbanku.com](https://tmpfiles.erbanku.com). Files expire after 15 minutes unless you set another time, from 1 minute to 7 days.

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
