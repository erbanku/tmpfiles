import { Hono } from "hono";
import { cors } from "hono/cors";
import { parseExpire } from "../src/lib/expire";
import { DEFAULT_EXPIRE_SECONDS, MAX_BYTES } from "../src/lib/limits";
import { safeName } from "../src/lib/name";
import type { AppEnv, FileRow } from "./env";
import {
  bodyWithLength,
  clientIp,
  contentDisposition,
  error,
  fileUrls,
  json,
  originOf,
  readPublicUrl,
} from "./http";
import { hashMatches, randomToken } from "./secret";
import { consumeRateLimit, deleteFile, ensureSchema, getFile, insertFile, purgeExpired } from "./store";
import { botUsername, handleTelegram } from "./telegram";

const app = new Hono<{ Bindings: AppEnv }>();

app.use("/api/*", cors({ origin: "*", allowMethods: ["GET", "POST", "DELETE", "OPTIONS"] }));
app.use("*", async (c, next) => {
  await ensureSchema(c.env);
  await next();
});

app.get("/api/v1/health", async (c) => {
  const username = await botUsername(c.env).catch(() => undefined);
  return json({
    ok: true,
    expire_default: DEFAULT_EXPIRE_SECONDS,
    max_bytes: MAX_BYTES,
    bot: username ? { configured: true, username } : { configured: false },
  });
});

app.post("/api/v1/upload", async (c) => {
  if (!(await consumeRateLimit(c.env, `ip:${clientIp(c.req.raw)}`))) {
    return error("That address has uploaded 60 files this hour.", 429);
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return error("Send the file as multipart form data.", 400);
  }

  const expire = parseExpire(form.get("expire"));
  if ("error" in expire) return error(expire.error, 400);

  try {
    const file = form.get("file");
    const link = form.get("url");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) return error("Files must be 100 MB or smaller.", 413);
      const deleteToken = randomToken();
      const row = await insertFile(c.env, {
        name: safeName(file.name),
        size: file.size,
        contentType: file.type || "application/octet-stream",
        source: "web",
        expiresAt: Date.now() + expire.seconds * 1000,
        deleteToken,
        body: file.stream(),
      });
      return stored(c.req.raw, row, deleteToken, expire.seconds);
    }

    if (typeof link === "string" && link.trim()) {
      const remote = await readPublicUrl(link.trim());
      const sourceName = filenameFromUrl(link, remote.headers.get("content-disposition"));
      const declared = Number(remote.headers.get("content-length") ?? "0");
      const payload = await bodyWithLength(remote.body ?? new ReadableStream(), declared);
      if (payload.size <= 0) return error("That link returned an empty file.", 400);
      const deleteToken = randomToken();
      const row = await insertFile(c.env, {
        name: sourceName,
        size: payload.size,
        contentType: remote.headers.get("content-type")?.split(";")[0]?.trim() || "application/octet-stream",
        source: "url",
        expiresAt: Date.now() + expire.seconds * 1000,
        deleteToken,
        body: payload.body,
      });
      return stored(c.req.raw, row, deleteToken, expire.seconds);
    }

    return error("Choose a file or paste a link.", 400);
  } catch (cause) {
    console.log(JSON.stringify({ event: "upload_failed", message: cause instanceof Error ? cause.message : "unknown" }));
    return error(publicMessage(cause), 400);
  }
});

app.get("/api/v1/files/:id", async (c) => {
  const row = await liveFile(c.env, c.req.param("id"));
  if (row instanceof Response) return row;
  const links = fileUrls(originOf(c.req.raw), row);
  return json({
    status: "success",
    data: {
      id: row.id,
      name: row.name,
      size: row.size,
      content_type: row.content_type,
      created_at: new Date(row.created_at).toISOString(),
      expires_at: new Date(row.expires_at).toISOString(),
      downloads: row.downloads,
      url: links.url,
      download: links.download,
    },
  });
});

app.delete("/api/v1/files/:id", async (c) => {
  const id = c.req.param("id");
  const row = await getFile(c.env, id);
  if (!row) return error("That file is already gone.", 404);
  const token = c.req.query("token") ?? bearer(c.req.header("authorization"));
  if (!token || !(await hashMatches(token, row.delete_token_hash))) {
    return error("The delete token does not match.", 403);
  }
  await deleteFile(c.env, id);
  return json({ status: "success" });
});

app.get("/dl/:id/:name", async (c) => {
  const row = await liveFile(c.env, c.req.param("id"));
  if (row instanceof Response) return row;
  const object = await c.env.BUCKET.get(`files/${row.id}`);
  if (!object) return error("That file is already gone.", 404);
  c.executionCtx.waitUntil(
    c.env.DB.prepare("UPDATE files SET downloads = downloads + 1 WHERE id = ?").bind(row.id).run(),
  );
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("content-type", row.content_type);
  headers.set("content-disposition", contentDisposition(row.name, row.content_type));
  headers.set("content-length", String(object.size));
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(object.body, { headers });
});

app.post("/telegram/webhook", (c) => {
  const linkOrigin = c.env.PUBLIC_ORIGIN?.trim() || originOf(c.req.raw);
  return handleTelegram(c.req.raw, c.env, linkOrigin);
});

function stored(request: Request, row: { id: string; name: string; size: number; expires_at: number }, deleteToken: string, seconds: number) {
  const links = fileUrls(originOf(request), row, deleteToken);
  return json(
    {
      status: "success",
      data: {
        ...links,
        id: row.id,
        name: row.name,
        size: row.size,
        expires: new Date(row.expires_at).toISOString(),
        expires_in: seconds,
      },
    },
    201,
  );
}

async function liveFile(env: AppEnv, id: string): Promise<FileRow | Response> {
  if (!/^[A-Za-z0-9]{8,32}$/.test(id)) return error("That file is already gone.", 404);
  const row = await getFile(env, id);
  if (!row) return error("That file is already gone.", 404);
  if (row.expires_at <= Date.now()) {
    await deleteFile(env, id);
    return error("This file has expired.", 410);
  }
  return row;
}

function bearer(header: string | undefined): string {
  return header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
}

function filenameFromUrl(raw: string, disposition: string | null): string {
  const starred = disposition ? /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1] : undefined;
  const plain = disposition ? /filename="?([^";]+)"?/i.exec(disposition)?.[1] : undefined;
  let fromHeader = starred ? decodeURIComponent(starred) : plain;
  if (!fromHeader) {
    try {
      const url = new URL(raw);
      const last = url.pathname.split("/").filter(Boolean).pop();
      fromHeader = last || `${url.hostname}.bin`;
    } catch {
      fromHeader = "file";
    }
  }
  return safeName(fromHeader);
}

function publicMessage(cause: unknown): string {
  if (cause instanceof Error && /file|link|minute|days|100 MB|private|redirect|empty|http/i.test(cause.message)) {
    return cause.message;
  }
  return "The upload did not finish.";
}

export default {
  fetch: (request, env, ctx) => app.fetch(request, env, ctx),
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(
      purgeExpired(env).catch((purgeError: unknown) => {
        console.log(
          JSON.stringify({
            event: "purge_failed",
            message: purgeError instanceof Error ? purgeError.message : "unknown",
          }),
        );
      }),
    );
  },
} satisfies ExportedHandler<AppEnv>;
