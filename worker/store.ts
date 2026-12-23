import { DEFAULT_EXPIRE_SECONDS, UPLOADS_PER_HOUR } from "../src/lib/limits";
import type { AppEnv, FileRow } from "./env";
import { sha256Hex } from "./secret";

let schemaReady: Promise<void> | undefined;

export function ensureSchema(env: AppEnv): Promise<void> {
  schemaReady ??= env.DB.batch([
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        size INTEGER NOT NULL,
        content_type TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        delete_token_hash TEXT NOT NULL,
        source TEXT NOT NULL,
        downloads INTEGER NOT NULL DEFAULT 0
      )`,
    ),
    env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_files_expires ON files (expires_at)"),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS tg_prefs (
        user_id TEXT PRIMARY KEY,
        expire_seconds INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
    ),
    env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS rate_limits (
        bucket TEXT NOT NULL,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL,
        PRIMARY KEY (bucket, window_start)
      )`,
    ),
  ]).then(() => undefined);
  return schemaReady;
}

export async function consumeRateLimit(env: AppEnv, bucket: string): Promise<boolean> {
  const windowStart = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  const existing = await env.DB.prepare(
    "SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?",
  )
    .bind(bucket, windowStart)
    .first<{ count: number }>();
  if (existing && existing.count >= UPLOADS_PER_HOUR) return false;
  await env.DB.prepare(
    `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1`,
  )
    .bind(bucket, windowStart)
    .run();
  return true;
}

export async function getFile(env: AppEnv, id: string): Promise<FileRow | null> {
  return env.DB.prepare("SELECT * FROM files WHERE id = ?").bind(id).first<FileRow>();
}

export async function deleteFile(env: AppEnv, id: string): Promise<void> {
  await env.BUCKET.delete(`files/${id}`);
  await env.DB.prepare("DELETE FROM files WHERE id = ?").bind(id).run();
}

export async function insertFile(
  env: AppEnv,
  input: {
    name: string;
    size: number;
    contentType: string;
    source: string;
    expiresAt: number;
    deleteToken: string;
    body: ReadableStream | ArrayBuffer | Blob;
  },
): Promise<FileRow> {
  const id = await uniqueId(env);
  try {
    const written = await env.BUCKET.put(`files/${id}`, input.body, {
      httpMetadata: { contentType: input.contentType || "application/octet-stream" },
    });
    if (!input.size) input = { ...input, size: written.size };
    return await insertRow(env, id, input);
  } catch (error) {
    await env.BUCKET.delete(`files/${id}`).catch(() => undefined);
    throw error;
  }
}

export async function insertRow(
  env: AppEnv,
  id: string,
  input: {
    name: string;
    size: number;
    contentType: string;
    source: string;
    expiresAt: number;
    deleteToken: string;
  },
): Promise<FileRow> {
  const deleteTokenHash = await sha256Hex(input.deleteToken);
  const createdAt = Date.now();
  try {
    await env.DB.prepare(
      `INSERT INTO files (id, name, size, content_type, created_at, expires_at, delete_token_hash, source, downloads)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    )
      .bind(
        id,
        input.name,
        input.size,
        input.contentType || "application/octet-stream",
        createdAt,
        input.expiresAt,
        deleteTokenHash,
        input.source,
      )
      .run();
  } catch (error) {
    await env.BUCKET.delete(`files/${id}`).catch(() => undefined);
    throw error;
  }

  return {
    id,
    name: input.name,
    size: input.size,
    content_type: input.contentType || "application/octet-stream",
    created_at: createdAt,
    expires_at: input.expiresAt,
    delete_token_hash: deleteTokenHash,
    source: input.source,
    downloads: 0,
  };
}

export async function uniqueId(env: AppEnv): Promise<string> {
  let candidate = Date.now();
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const id = String(candidate);
    const existing = await env.DB.prepare("SELECT id FROM files WHERE id = ?").bind(id).first();
    if (!existing) return id;
    candidate += 1;
  }
  throw new Error("Could not allocate a file id");
}

export async function purgeExpired(env: AppEnv): Promise<void> {
  await ensureSchema(env);
  const now = Date.now();
  for (;;) {
    const page = await env.DB.prepare("SELECT id FROM files WHERE expires_at <= ? LIMIT 50")
      .bind(now)
      .all<{ id: string }>();
    const ids = page.results.map((row) => row.id);
    if (!ids.length) break;
    await env.BUCKET.delete(ids.map((id) => `files/${id}`));
    const placeholders = ids.map(() => "?").join(", ");
    await env.DB.prepare(`DELETE FROM files WHERE id IN (${placeholders})`)
      .bind(...ids)
      .run();
    if (ids.length < 50) break;
  }
  await env.DB.prepare("DELETE FROM rate_limits WHERE window_start < ?")
    .bind(now - 2 * 3_600_000)
    .run();
}

export async function telegramExpire(env: AppEnv, userId: string): Promise<number> {
  const row = await env.DB.prepare("SELECT expire_seconds FROM tg_prefs WHERE user_id = ?")
    .bind(userId)
    .first<{ expire_seconds: number }>();
  return row?.expire_seconds ?? DEFAULT_EXPIRE_SECONDS;
}

export async function setTelegramExpire(env: AppEnv, userId: string, seconds: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO tg_prefs (user_id, expire_seconds, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET expire_seconds = excluded.expire_seconds, updated_at = excluded.updated_at`,
  )
    .bind(userId, seconds, Date.now())
    .run();
}
