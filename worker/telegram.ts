import { isoExpiry } from "./lifetime";
import { formatDuration, parseExpire } from "../src/lib/expire";
import { DEFAULT_EXPIRE_SECONDS, TELEGRAM_MAX_BYTES } from "../src/lib/limits";
import { safeName } from "../src/lib/name";
import type { AppEnv } from "./env";
import { bodyWithLength, fileUrls } from "./http";
import { randomToken, secretsMatch } from "./secret";
import {
  consumeRateLimit,
  insertFile,
  setTelegramExpire,
  telegramExpire,
} from "./store";

type TelegramFile = {
  file_id: string;
  file_name?: string;
  mime_type?: string;
  file_size?: number;
};

type TelegramMessage = {
  chat: { id: number };
  from?: { id: number };
  text?: string;
  caption?: string;
  document?: TelegramFile;
  video?: TelegramFile;
  audio?: TelegramFile;
  voice?: TelegramFile;
  photo?: TelegramFile[];
};

type TelegramUpdate = { message?: TelegramMessage };

let botIdentity: { at: number; username: string } | undefined;

export async function botUsername(env: AppEnv): Promise<string | undefined> {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return undefined;
  if (botIdentity && Date.now() - botIdentity.at < 10 * 60 * 1000) return botIdentity.username;
  const response = await fetch(`https://api.telegram.org/bot${token}/getMe`);
  if (!response.ok) return undefined;
  const payload = (await response.json()) as { ok?: boolean; result?: { username?: string } };
  const username = payload.result?.username;
  if (!username) return undefined;
  botIdentity = { at: Date.now(), username };
  return username;
}

export async function handleTelegram(request: Request, env: AppEnv, origin: string): Promise<Response> {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) return new Response("Telegram bot is not configured", { status: 503 });
  const expected = env.TELEGRAM_WEBHOOK_SECRET?.trim();
  const provided = (request.headers.get("x-telegram-bot-api-secret-token") ?? "").trim();
  if (expected && !(await secretsMatch(provided, expected))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const update = (await request.json()) as TelegramUpdate;
  const message = update.message;
  if (!message) return new Response("ok");

  const userId = String(message.from?.id ?? message.chat.id);
  const text = message.text?.trim();
  if (text?.startsWith("/")) {
    await reply(token, message.chat.id, await commandReply(env, text, userId));
    return new Response("ok");
  }

  const media = pickMedia(message);
  if (!media) {
    await reply(
      token,
      message.chat.id,
      "Send a file, photo, video, or audio clip. /expire 12h changes your default lifetime. A caption of 30m applies to that one file.",
    );
    return new Response("ok");
  }

  if (media.file_size && media.file_size > TELEGRAM_MAX_BYTES) {
    await reply(token, message.chat.id, "Telegram can hand the bot files up to 20 MB. Larger files go through the website.");
    return new Response("ok");
  }

  if (!(await consumeRateLimit(env, `tg:${userId}`))) {
    await reply(token, message.chat.id, "That is 60 uploads in an hour. Wait a bit, then send the next file.");
    return new Response("ok");
  }

  try {
    const caption = message.caption?.trim().replace(/^expire\s+/i, "");
    const parsed = caption ? parseExpire(caption) : { seconds: await telegramExpire(env, userId) };
    const seconds = "seconds" in parsed ? parsed.seconds : await telegramExpire(env, userId);
    const stored = await storeTelegramFile(env, token, media, seconds);
    const links = fileUrls(origin, stored, stored.deleteToken);
    const kept = formatDuration(seconds);
    await reply(
      token,
      message.chat.id,
      [
        seconds === -1 ? "Permanent" : `Stored for ${kept}.`,
        "",
        links.url,
        `Direct: ${links.download}`,
        `Deletes: ${isoExpiry(stored.expires_at) ?? "Never"}`,
        `Delete now: ${links.delete_url}`,
      ].join("\n"),
    );
  } catch (cause) {
    const messageText = cause instanceof Error ? cause.message : "The upload did not finish.";
    await reply(token, message.chat.id, messageText);
  }
  return new Response("ok");
}

async function commandReply(env: AppEnv, text: string, userId: string): Promise<string> {
  const match = /^\/([a-z0-9_]+)(?:@\w+)?(?:\s+([\s\S]+))?$/i.exec(text);
  const command = match?.[1]?.toLowerCase() ?? "";
  const arg = match?.[2]?.trim() ?? "";
  if (command === "start" || command === "help") {
    return [
      "Send a file and I will reply with a link.",
      "The default lifetime is 1 hour.",
      "/expire shows your default.",
      "/expire 30m, /expire 30d, or /expire permanent changes it.",
      "/expire default puts it back to 1 hour.",
      "Put 45m in the caption to override one upload.",
      "Files through Telegram are limited to 20 MB.",
    ].join("\n");
  }
  if (command === "expire") {
    if (!arg || arg.toLowerCase() === "default") {
      if (arg.toLowerCase() === "default") await setTelegramExpire(env, userId, DEFAULT_EXPIRE_SECONDS);
      const seconds = await telegramExpire(env, userId);
      return `Your default lifetime is ${formatDuration(seconds)}.`;
    }
    const parsed = parseExpire(arg);
    if ("error" in parsed) return parsed.error;
    await setTelegramExpire(env, userId, parsed.seconds);
    return `Your default lifetime is now ${formatDuration(parsed.seconds)}.`;
  }
  return "Unknown command. /help lists what I can do.";
}

function pickMedia(message: TelegramMessage): TelegramFile | undefined {
  if (message.document) return message.document;
  if (message.video) return message.video;
  if (message.audio) return message.audio;
  if (message.voice) return { ...message.voice, file_name: message.voice.file_name ?? "voice.ogg" };
  const photo = message.photo?.at(-1);
  if (photo) return { ...photo, file_name: "photo.jpg", mime_type: photo.mime_type ?? "image/jpeg" };
  return undefined;
}

async function storeTelegramFile(env: AppEnv, token: string, media: TelegramFile, seconds: number) {
  const meta = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(media.file_id)}`);
  const payload = (await meta.json()) as { ok?: boolean; result?: { file_path?: string; file_size?: number } };
  const filePath = payload.result?.file_path;
  if (!meta.ok || !filePath) throw new Error("Telegram did not return the file.");
  if ((payload.result?.file_size ?? 0) > TELEGRAM_MAX_BYTES) {
    throw new Error("Telegram can hand the bot files up to 20 MB.");
  }
  const downloaded = await fetch(`https://api.telegram.org/file/bot${token}/${filePath}`);
  if (!downloaded.ok || !downloaded.body) throw new Error("Telegram did not send the file bytes.");
  const declared = Number(downloaded.headers.get("content-length") ?? payload.result?.file_size ?? 0);
  if (declared > TELEGRAM_MAX_BYTES) throw new Error("Telegram can hand the bot files up to 20 MB.");
  const storedBody = await bodyWithLength(downloaded.body, declared, TELEGRAM_MAX_BYTES);
  const name = safeName(media.file_name ?? filePath.split("/").pop());
  const deleteToken = randomToken();
  const row = await insertFile(env, {
    name,
    size: storedBody.size,
    contentType: media.mime_type ?? downloaded.headers.get("content-type") ?? "application/octet-stream",
    source: "telegram",
    seconds,
    deleteToken,
    body: storedBody.body,
  });
  return { ...row, deleteToken };
}

async function reply(token: string, chatId: number, text: string): Promise<void> {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
  });
}
