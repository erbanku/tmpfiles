import { mediaType } from "../src/lib/media";
import { isLocale, splitLocalePath } from "../src/lib/locale";
import { textFormat, PREVIEW_BYTES } from "../src/lib/text";
import { senderPrompt } from "../src/lib/transfer";
import { monthly, statsResponse } from "./report";
import { expiry, isoExpiry, utcSecond } from "./lifetime";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { formatDuration, parseExpire } from "../src/lib/expire";
import { curlDownloadCommand, formatBytes } from "../src/lib/format";
import { DEFAULT_EXPIRE_SECONDS, MAX_BYTES, MAX_FILES } from "../src/lib/limits";
import { anonymousName, fileExtension, safeName } from "../src/lib/name";
import type { AppEnv, FileRow } from "./env";
import {
  byteRange,
  bodyWithLength,
  isCli,
  clientIp,
  contentDisposition,
  error,
  fileUrls,
  json,
  originOf,
  readPublicUrl,
} from "./http";
import { hashMatches, randomToken } from "./secret";
import { consumeRateLimit, deleteFile, ensureSchema, getFile, insertFile, purgeExpired, uploadSource } from "./store";
import { registerMultipart } from "./multipart";
import { botUsername, handleTelegram } from "./telegram";

const app = new Hono<{ Bindings: AppEnv }>();

app.use("/api/*", cors({ origin: "*", allowMethods: ["GET", "POST", "DELETE", "OPTIONS"] }));
app.use("*", async (c, next) => {
  await ensureSchema(c.env);
  await next();
});

app.get("/api/internal/storage", c => statsResponse(c.req.raw, c.env));

app.get("/api/v1/health", async (c) => {
  const username = await botUsername(c.env).catch(() => undefined);
  return json({
    ok: true,
    expire_default: DEFAULT_EXPIRE_SECONDS,
    max_bytes: MAX_BYTES,
    bot: username ? { configured: true, username } : { configured: false },
  });
});

async function rawUpload(c: {
  req: { raw: Request; param: (key: string) => string | undefined; query: (key: string) => string | undefined; header: (key: string) => string | undefined };
  env: AppEnv;
}) {
  if (!(await consumeRateLimit(c.env, `ip:${clientIp(c.req.raw)}`))) {
    return error("That address has uploaded 60 files this hour.", 429);
  }
  const url = new URL(c.req.raw.url);
  const expire = parseExpire(c.req.query("expire"));
  if ("error" in expire) return error(expire.error, 400);
  const length = Number(c.req.header("content-length") ?? "0");
  if (length > MAX_BYTES) return error("Files must be 3 GB or smaller.", 413);
  if (!c.req.raw.body) return error("That file is empty.", 400);

  let nameFromPath: string | undefined;
  try {
    nameFromPath = c.req.param("name");
  } catch {
    nameFromPath = undefined;
  }
  const nameFromQuery = url.searchParams.get("name");
  const nameFromHeader = c.req.header("x-file-name");
  const rawName = nameFromPath || nameFromQuery || nameFromHeader || "file";

  try {
    const payload = await bodyWithLength(c.req.raw.body, length);
    const deleteToken = randomToken();
    const row = await insertFile(c.env, {
      name: c.req.query("anonymize") === "1" ? await anonymousName(rawName) : safeName(rawName),
      size: payload.size,
      contentType: c.req.header("content-type")?.split(";")[0]?.trim() || "application/octet-stream",
      source: uploadSource(c.req.query("client")),
      seconds: expire.seconds,
      deleteToken,
      body: payload.body,
    });
    if (row.size <= 0) {
      await deleteFile(c.env, row.id);
      return error("That file is empty.", 400);
    }
    return stored(c.req.raw, row, deleteToken, expire.seconds);
  } catch (cause) {
    console.log(JSON.stringify({ event: "upload_failed", message: cause instanceof Error ? cause.message : "unknown" }));
    return error(publicMessage(cause), 400);
  }
}

app.put("/api/v1/upload/", (c) => rawUpload(c));
app.put("/api/v1/upload", (c) => rawUpload(c));
app.put("/api/v1/upload/:name", (c) => rawUpload(c));
app.put("/", (c) => rawUpload(c));
app.put("/:name", (c) => rawUpload(c));
app.post("/api/v1/upload/raw", (c) => rawUpload(c));
app.post("/api/v1/upload/raw/:name", (c) => rawUpload(c));

app.post("/api/v1/upload", async (c) => {
  if (!(await consumeRateLimit(c.env, `ip:${clientIp(c.req.raw)}`))) {
    return error("That address has uploaded 60 files this hour.", 429);
  }

  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return rawUpload(c);
  }

  let form: FormData;
  try {
    form = await c.req.formData();
  } catch {
    return error("Send the file as multipart form data.", 400);
  }

  const field = (name: string) => {
    for (const [key, value] of form.entries()) {
      if (key.toLowerCase() === name) return value;
    }
    return null;
  };
  const expire = parseExpire(field("expire") || c.req.query("expire"));
  if ("error" in expire) return error(expire.error, 400);

  try {
    const files = [...form.entries()].flatMap(([key, value]) =>
      !["url", "expire"].includes(key.toLowerCase()) && value instanceof File && value.size > 0 ? [value] : [],
    );
    const link = field("url");
    if (files.length) {
      if (files.length > MAX_FILES) return error(`Send ${MAX_FILES} files at most.`, 400);
      if (files.some((file) => file.size > MAX_BYTES)) return error("Files must be 3 GB or smaller.", 413);
      for (let extra = 1; extra < files.length; extra += 1) {
        if (!(await consumeRateLimit(c.env, `ip:${clientIp(c.req.raw)}`))) {
          return error("That address has uploaded 60 files this hour.", 429);
        }
      }
      const saved: Saved[] = [];
      try {
        for (const file of files) {
          const deleteToken = randomToken();
          const row = await insertFile(c.env, {
            name: field("anonymize") === "1" ? await anonymousName(file.name) : safeName(file.name),
            size: file.size,
            contentType: file.type || "application/octet-stream",
            source: uploadSource(c.req.query("client")),
            seconds: expire.seconds,
            deleteToken,
            body: file.stream(),
          });
          saved.push({ row, deleteToken });
        }
      } catch (cause) {
        await Promise.all(saved.map(({ row }) => deleteFile(c.env, row.id)));
        throw cause;
      }
      return storedAll(c.req.raw, saved, expire.seconds);
    }

    if (typeof link === "string" && link.trim()) {
      const remote = await readPublicUrl(link.trim());
      const sourceName = filenameFromUrl(link, remote.headers.get("content-disposition"));
      const declared = Number(remote.headers.get("content-length") ?? "0");
      const payload = await bodyWithLength(remote.body ?? new ReadableStream(), declared);
      const deleteToken = randomToken();
      const row = await insertFile(c.env, {
        name: field("anonymize") === "1" ? await anonymousName(sourceName) : sourceName,
        size: payload.size,
        contentType: remote.headers.get("content-type")?.split(";")[0]?.trim() || "application/octet-stream",
        source: "url",
        seconds: expire.seconds,
        deleteToken,
        body: payload.body,
      });
      if (row.size <= 0) {
        await deleteFile(c.env, row.id);
        return error("That link returned an empty file.", 400);
      }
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
      expires_at: isoExpiry(row.expires_at),
      downloads: row.downloads,
      url: links.url,
      download: links.download,
      short_download: links.short_download,
    },
  });
});

app.get("/api/v1/files/:id/text",async c=>{
  const row=await liveFile(c.env,c.req.param("id"));
  if(row instanceof Response)return row;
  if(!textFormat(row.name,row.content_type)||row.size>PREVIEW_BYTES)return error("Preview unavailable.",415);
  const object=await c.env.BUCKET.get(row.object_key ?? `files/${row.id}`);
  if(!object)return error("That file is already gone.",404);
  return new Response(object.body,{headers:{
    "content-type":"text/plain; charset=utf-8",
    "cache-control":"private, no-store",
    "content-security-policy":"sandbox; default-src 'none'",
    "x-content-type-options":"nosniff"
  }});
});

app.post("/api/v1/files/:id/extend", async c => {
  const id = c.req.param("id");
  const body = await c.req.json<{expire?: unknown}>().catch(() => null);
  if (typeof body?.expire !== "string" && typeof body?.expire !== "number") return error("Choose a lifetime.",400);
  const now = Date.now();
  const parsed = parseExpire(body.expire, now);
  if ("error" in parsed) return error(parsed.error,400);
  const until = expiry(parsed.seconds, now);
  const result = await c.env.DB.prepare(
    "UPDATE files SET expires_at=? WHERE id=? AND expires_at > ? AND expires_at < ?"
  ).bind(until,id,now,until).run();
  if (!result.meta.changes) return error("Choose a later expiry for an active file.",409);
  return json({status:"success", data:{expires_at:isoExpiry(until)}});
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

app.on("GET", [
  "/d/:id", "/d/:id/:name", "/dl/:id/:name", "/:lifetime/dl/:id/:name",
  "/:lifetime/dl/:date/:time/:name", "/:lifetime/:date/:time/:name",
], async (c) => {
  const slug = c.req.param("lifetime");
  const limit = parseExpire(slug);
  if (slug && (!/^(permanent|\d+[smhd])$/.test(slug) || "error" in limit)) {
    return error("Invalid download lifetime.", 404);
  }
  const { date, time, name } = c.req.param();
  let id = c.req.param("id");
  const dot = c.req.path.startsWith("/d/") && !name ? id.indexOf(".") : -1;
  const extension = dot > 0 ? id.slice(dot) : "";
  if (extension) id = id.slice(0, dot);
  if (date && time) {
    const stamp = utcSecond(date, time);
    if (stamp === null) return error("Invalid UTC timestamp.", 404);
    const ms = c.req.query("ms");
    if (ms !== undefined && !/^\d{3}$/.test(ms)) return error("Invalid timestamp.", 404);
    id = ms ? String(stamp) + ms : await c.env.DB.prepare(
      "SELECT id FROM download_paths WHERE stamp=? AND name=?"
    ).bind(stamp, name).first<string>("id") ?? "";
  }
  const row = await liveFile(c.env, id);
  if (row instanceof Response) return row;
  if (extension && extension !== fileExtension(row.name)) return error("File not found.", 404);
  if (date && name !== row.name) return error("File not found.", 404);
  if (slug && "seconds" in limit && limit.seconds > 0 && Date.now() >= row.created_at + limit.seconds * 1000) {
    return error("This download link has expired.", 410);
  }
  const media = mediaType(row.name, row.content_type);
  const preview = media && c.req.query("preview") !== undefined;
  const download = c.req.query("download") !== undefined || (media && !preview);
  const head = c.req.method === "HEAD";
  const range = media && !head && !c.req.header("If-Range")
    ? byteRange(c.req.header("Range"), row.size) : undefined;
  if (range === null) {
    return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${row.size}` } });
  }
  const key = row.object_key ?? `files/${row.id}`;
  const object = head ? await c.env.BUCKET.head(key) : await c.env.BUCKET.get(key, { range });
  if (!object) return error("That file is already gone.", 404);
  if (!head && !range?.offset && !preview) {
    c.executionCtx.waitUntil(
      c.env.DB.prepare("UPDATE files SET downloads = downloads + 1 WHERE id = ?").bind(row.id).run(),
    );
  }
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("content-type", media ?? row.content_type);
  headers.set("content-disposition", contentDisposition(row.name, download ? "application/octet-stream" : media ?? row.content_type));
  headers.set("content-length", String(range?.length ?? object.size));
  if (media) headers.set("accept-ranges", "bytes");
  if (range) headers.set("content-range", `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
  headers.set("cache-control", "private, no-store");
  headers.set("content-security-policy", "sandbox; default-src 'none'; style-src 'unsafe-inline'");
  headers.set("x-content-type-options", "nosniff");
  return new Response("body" in object ? object.body as ReadableStream : null, { status: range ? 206 : 200, headers });
});

registerMultipart(app, stored);

app.post("/telegram/webhook", (c) => {
  const linkOrigin = c.env.PUBLIC_ORIGIN?.trim() || originOf(c.req.raw);
  return handleTelegram(c.req.raw, c.env, linkOrigin);
});

function wantsJson(request: Request): boolean {
  const accept = request.headers.get("accept") ?? "";
  return accept.includes("application/json") || new URL(request.url).searchParams.has("json");
}

type Saved = { row: { id: string; name: string; size: number; created_at: number; expires_at: number }; deleteToken: string };

function stored(request: Request, row: Saved["row"], deleteToken: string, seconds: number) {
  return storedAll(request, [{ row, deleteToken }], seconds);
}

function storedAll(request: Request, saved: Saved[], seconds: number) {
  const items = saved.map(({ row, deleteToken }) => ({
    ...fileUrls(originOf(request), row, deleteToken),
    id: row.id,
    name: row.name,
    size: row.size,
    expires: isoExpiry(row.expires_at),
    expires_in: seconds === -1 ? null : seconds,
  }));
  if (isCli(request) && !wantsJson(request)) {
    const blocks = items.map((item) =>
      [
        !item.expires ? `${item.name} · ${formatBytes(item.size)} · Permanent` : `${item.name} · ${formatBytes(item.size)} · keeps for ${formatDuration(seconds)} (until ${item.expires.replace("T", " ").slice(0, 19)} UTC)`,
        "",
        `page      ${item.url}`,
        `download  ${item.download}`,
        `curl      ${curlDownloadCommand(item.name, item.download)}`,
        `delete    curl -X DELETE '${item.delete_url}'`,
      ].join("\n"),
    );
    return new Response(`${blocks.join("\n\n")}\n\nadd -H 'accept: application/json' for the json reply\n`, {
      status: 201,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return json({ status: "success", data: items.length === 1 ? items[0] : items }, 201);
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
  if (cause instanceof Error && /file|link|minute|days|GB|private|redirect|empty|http/i.test(cause.message)) {
    return cause.message;
  }
  return "The upload did not finish.";
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (request.method === "PUT" && /^\/[^/]*$/.test(path)) return app.fetch(request, env, ctx);
    const route = splitLocalePath(path);
    if (route.path === "/agents.md" || route.path === "/agents.txt") {
      const requested = route.locale ?? new URL(request.url).searchParams.get("lang");
      const lang = isLocale(requested) ? requested : "en";
      if (!route.locale && requested === "en") {
        const target = new URL(path, request.url);
        return Response.redirect(target.href, 308);
      }
      const prompt = senderPrompt(originOf(request), lang);
      if (route.path === "/agents.txt") {
        return new Response(prompt, { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Language": lang } });
      }
      if (request.headers.get("accept")?.includes("text/html")) {
        const page = await env.ASSETS.fetch(new Request(new URL("/", request.url), request));
        const html = new Response(page.body, page);
        html.headers.append("Vary", "Accept");
        return html;
      }
      const title = { en: "File transfers", it: "Trasferimento file", de: "Dateiübertragungen", ug: "ھۆججەت يوللاش", "zh-CN": "文件传输" }[lang];
      const body = prompt.split("\n")
        .map(line => line.startsWith("curl ") ? ["```sh", line, "```"].join("\n") : line)
        .join("\n\n");
      return new Response("# tmpfiles · " + title + "\n\n" + body + "\n", {
        headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Language": lang, "Vary": "Accept" },
      });
    }
    if (route.locale && (request.method === "GET" || request.method === "HEAD")) {
      const page = await env.ASSETS.fetch(new Request(new URL("/", request.url), { method: request.method }));
      const response = new Response(page.body, page);
      response.headers.set("Content-Language", route.locale);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    if (!/^\/(?:api|telegram|d|dl|[^/]+\/dl|[^/]+\/\d{8}\/\d{6})(?:\/|$)/.test(path)) return env.ASSETS.fetch(request);
    return app.fetch(request, env, ctx);
  },
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(monthly(env, new Date(_controller.scheduledTime)));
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
