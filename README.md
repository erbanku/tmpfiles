# tmpfiles

Temporary file host for [tmpfiles.erbanku.com](https://tmpfiles.erbanku.com). Files expire after 4 hours unless you set another time, from 1 minute to 7 days.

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
pnpm wrangler secret put TELEGRAM_WEBHOOK_SECRET
TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... pnpm telegram:setup
```

Copy `.dev.vars.example` to `.dev.vars` for local bot tests. Do not commit `.dev.vars`.
