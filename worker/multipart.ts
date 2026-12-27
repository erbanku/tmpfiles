import { Hono } from "hono";
import { parseExpire } from "../src/lib/expire";
import { MAX_BYTES } from "../src/lib/limits";
import { safeName } from "../src/lib/name";
import type { AppEnv } from "./env";
import { clientIp, error, json } from "./http";
import { randomToken } from "./secret";
import { consumeRateLimit, insertRow, reserve, keyFor, LARGE_FILE_BYTES } from "./store";

export const PART_SIZE = 32 * 1024 * 1024;

type StartBody = {
  name?: string;
  size?: number;
  content_type?: string;
  expire?: unknown;
};

function validId(id: string): boolean {
  return /^[A-Za-z0-9]{8,32}$/.test(id);
}

type Stored = (request: Request, row: { id: string; name: string; size: number; created_at: number; expires_at: number }, deleteToken: string, seconds: number) => Response;

export function registerMultipart(app: Hono<{ Bindings: AppEnv }>, stored: Stored) {
  app.post("/api/v1/upload/multipart/start", async (c) => {
    if (!(await consumeRateLimit(c.env, `ip:${clientIp(c.req.raw)}`))) {
      return error("That address has uploaded 60 files this hour.", 429);
    }
    let body: StartBody;
    try {
      body = (await c.req.json()) as StartBody;
    } catch {
      return error("Send JSON with name, size, and expire.", 400);
    }
    const size = Number(body.size);
    if (!Number.isSafeInteger(size) || size <= 0) return error("That file is empty.", 400);
    if (size > MAX_BYTES) return error("Files must be 3 GB or smaller.", 413);
    const expire = parseExpire(body.expire);
    if ("error" in expire) return error(expire.error, 400);

    const name = safeName(typeof body.name === "string" ? body.name : "file");
    const { id, key } = await reserve(c.env, name, "web", size);
    const upload = await c.env.BUCKET.createMultipartUpload(key, {
      httpMetadata: { contentType: body.content_type || "application/octet-stream" },
      customMetadata: { declaredSize: String(size) },
    });
    const deleteToken = randomToken();
    return json({
      status: "success",
      data: {
        id,
        upload_id: upload.uploadId,
        part_size: PART_SIZE,
        expire_seconds: expire.seconds,
        token: deleteToken,
      },
    });
  });

  app.post("/api/v1/upload/multipart/:id/part", async (c) => {
    const id = c.req.param("id");
    if (!validId(id)) return error("That upload is unknown.", 404);
    const uploadId = c.req.query("upload_id") ?? "";
    const partNumber = Number(c.req.query("part") ?? "0");
    if (!uploadId || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10_000) {
      return error("That part is not valid.", 400);
    }
    if (!c.req.raw.body) return error("That part is empty.", 400);
    const upload = c.env.BUCKET.resumeMultipartUpload(await keyFor(c.env,id), uploadId);
    try {
      const part = await upload.uploadPart(partNumber, c.req.raw.body);
      return json({ status: "success", data: { etag: part.etag, part_number: partNumber } });
    } catch {
      return error("That part did not upload. Start the upload again.", 400);
    }
  });

  app.post("/api/v1/upload/multipart/:id/complete", async (c) => {
    const id = c.req.param("id");
    if (!validId(id)) return error("That upload is unknown.", 404);
    let body: {
      upload_id?: string;
      parts?: { part_number?: number; etag?: string }[];
      name?: string;
      content_type?: string;
      expire?: unknown;
      token?: string;
    };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return error("Send JSON with the uploaded parts.", 400);
    }
    if (!body.upload_id || !Array.isArray(body.parts) || body.parts.length === 0) {
      return error("Send the uploaded parts.", 400);
    }
    const expire = parseExpire(body.expire);
    if ("error" in expire) return error(expire.error, 400);
    const token = typeof body.token === "string" ? body.token : "";
    if (!token) return error("The upload token is missing.", 400);

    const parts = body.parts.map((part) => ({
      partNumber: Number(part.part_number),
      etag: String(part.etag ?? ""),
    }));
    if (parts.some((part) => !Number.isInteger(part.partNumber) || !part.etag)) {
      return error("Some parts are not valid.", 400);
    }

    const key = await keyFor(c.env,id);
    const upload = c.env.BUCKET.resumeMultipartUpload(key, body.upload_id);
    try {
      const object = await upload.complete(parts);
      if (object.size > MAX_BYTES) {
        await c.env.BUCKET.delete(key);
        return error("Files must be 3 GB or smaller.", 413);
      }
      if (object.customMetadata?.declaredSize && (object.size > LARGE_FILE_BYTES) !== key.startsWith("large/")) {
        await c.env.BUCKET.delete(key);
        return error("That upload did not finish. Start it again.", 400);
      }
      const row = await insertRow(c.env, id, {
        name: key.startsWith("files/") ? safeName(body.name || "file") : key.slice(key.indexOf("_")+1),
        size: object.size,
        contentType: body.content_type || "application/octet-stream",
        source: "web",
        seconds: expire.seconds,
        deleteToken: token,
      });
      return stored(c.req.raw, row, token, expire.seconds);
    } catch (cause) {
      if (cause instanceof Error && /3 GB/.test(cause.message)) return error(cause.message, 413);
      return error("That upload did not finish. Start it again.", 400);
    }
  });

  app.post("/api/v1/upload/multipart/:id/abort", async (c) => {
    const id = c.req.param("id");
    if (!validId(id)) return error("That upload is unknown.", 404);
    let uploadId = "";
    try {
      uploadId = ((await c.req.json()) as { upload_id?: string }).upload_id ?? "";
    } catch {
      uploadId = "";
    }
    if (!uploadId) return error("The upload id is missing.", 400);
    const upload = c.env.BUCKET.resumeMultipartUpload(await keyFor(c.env,id), uploadId);
    await upload.abort().catch(() => undefined);
    return json({ status: "success" });
  });
}
