const token = process.env.TELEGRAM_BOT_TOKEN;
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
const origin = process.env.PUBLIC_ORIGIN ?? "https://tmpfiles.erbanku.com";

if (!token) {
  console.error("Set TELEGRAM_BOT_TOKEN.");
  process.exit(1);
}

const webhook = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    url: `${origin}/telegram/webhook`,
    secret_token: secret,
    allowed_updates: ["message"],
  }),
});
const webhookBody = await webhook.json();
if (!webhook.ok || webhookBody.ok === false) {
  console.error("setWebhook failed");
  process.exit(1);
}

const commands = await fetch(`https://api.telegram.org/bot${token}/setMyCommands`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    commands: [
      { command: "expire", description: "Show or set the default lifetime" },
      { command: "help", description: "How to send a file" },
    ],
  }),
});
if (!commands.ok) {
  console.error("setMyCommands failed");
  process.exit(1);
}

const me = await fetch(`https://api.telegram.org/bot${token}/getMe`);
const profile = await me.json();
const username = profile.result?.username ?? "";
console.log(username ? `Webhook set for @${username}` : "Webhook set");
