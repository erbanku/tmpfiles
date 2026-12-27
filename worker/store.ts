import { expiry } from "./lifetime";
import { DEFAULT_EXPIRE_SECONDS, UPLOADS_PER_HOUR } from "../src/lib/limits";
import type { AppEnv, FileRow } from "./env";
import { sha256Hex } from "./secret";

export const LARGE_FILE_BYTES = 500_000_000;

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
    // Reserve the first upload in each UTC second/name pair. Later duplicates
    // use their millisecond suffix and cannot take over a deleted link.
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS download_paths (
      stamp INTEGER, name TEXT, id TEXT UNIQUE REFERENCES files(id) ON DELETE CASCADE,
      PRIMARY KEY(stamp,name))`),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS schema_updates (name TEXT PRIMARY KEY)"),
    env.DB.prepare(`INSERT OR IGNORE INTO download_paths(stamp,name,id)
      SELECT CAST(id AS INTEGER)/1000,name,id FROM files
      WHERE NOT EXISTS (SELECT 1 FROM schema_updates WHERE name='paths') ORDER BY id`),
    env.DB.prepare("INSERT OR IGNORE INTO schema_updates VALUES('paths')"),
    env.DB.prepare("DROP TRIGGER IF EXISTS register_download"),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS object_keys (
      id TEXT PRIMARY KEY, object_key TEXT NOT NULL UNIQUE, started INTEGER NOT NULL)`),
    env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS release_key AFTER DELETE ON files BEGIN
      DELETE FROM object_keys WHERE id=OLD.id;
      END`),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS reports (month TEXT PRIMARY KEY, data TEXT, sent INTEGER DEFAULT 0)"),
    env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS activity (month TEXT PRIMARY KEY, uploads INTEGER DEFAULT 0, downloads INTEGER DEFAULT 0, automatic INTEGER DEFAULT 0, manual INTEGER DEFAULT 0, reclaimed INTEGER DEFAULT 0)",
    ),
    env.DB.prepare("INSERT OR IGNORE INTO activity(month) VALUES(strftime('%Y-%m','now','+8 hours'))"),
    ...[
      ["uploads", "INSERT", "uploads=uploads+1"],
      ["downloads", "UPDATE OF downloads", "downloads=downloads+1"],
      [
        "deletions",
        "DELETE",
        `reclaimed=reclaimed+OLD.size,
        automatic=automatic+(OLD.expires_at <= unixepoch()*1000+999),
        manual=manual+(OLD.expires_at > unixepoch()*1000+999)`,
      ],
    ].map(([name, event, assignment]) =>
      env.DB.prepare(`CREATE TRIGGER IF NOT EXISTS count_${name}
      AFTER ${event} ON files BEGIN
      INSERT OR IGNORE INTO activity(month) VALUES(strftime('%Y-%m','now','+8 hours'));
      UPDATE activity SET ${assignment} WHERE month=strftime('%Y-%m','now','+8 hours');
      END`),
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
  const existing = await env.DB.prepare("SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?")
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
  return env.DB.prepare("SELECT files.*, object_key FROM files LEFT JOIN object_keys USING(id) WHERE files.id = ?")
    .bind(id)
    .first<FileRow>();
}

export async function deleteFile(env: AppEnv, id: string): Promise<void> {
  await env.BUCKET.delete(await keyFor(env, id));
  await env.DB.prepare("DELETE FROM files WHERE id = ?").bind(id).run();
}

export async function insertFile(
  env: AppEnv,
  input: {
    name: string;
    size: number;
    contentType: string;
    source: string;
    seconds: number;
    deleteToken: string;
    body: ReadableStream | ArrayBuffer | Blob;
  },
): Promise<FileRow> {
  const { id, key } = await reserve(env, input.name, input.source, input.size);
  try {
    const written = await env.BUCKET.put(key, input.body, {
      httpMetadata: { contentType: input.contentType || "application/octet-stream" },
    });
    if (!input.size) input = { ...input, size: written.size };
    return await insertRow(env, id, input);
  } catch (error) {
    await env.BUCKET.delete(key).catch(() => undefined);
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
    seconds: number;
    deleteToken: string;
  },
): Promise<FileRow> {
  const deleteTokenHash = await sha256Hex(input.deleteToken);
  const createdAt = Date.now();
  const expiresAt = expiry(input.seconds, createdAt);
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
      expiresAt,
      deleteTokenHash,
      input.source,
    )
    .run();

  return {
    id,
    name: input.name,
    size: input.size,
    content_type: input.contentType || "application/octet-stream",
    created_at: createdAt,
    expires_at: expiresAt,
    delete_token_hash: deleteTokenHash,
    source: input.source,
    downloads: 0,
  };
}

export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function uploadSource(client?: string) {
  return client === "sharex" || client === "shortcuts" ? client : "web";
}

export function objectKey(id: string, name: string, time: number, source = "web", size = 0) {
  const date = new Date(time).toISOString().slice(0, 10).replaceAll("-", "/");
  const folder = source === "sharex" ? "ShareX/" : source === "shortcuts" ? "Shortcuts/" : "";
  const tier = size > LARGE_FILE_BYTES ? "large/" : "";
  return `${tier}${folder}${date}/${id}_${name}`;
}

export async function reserve(env: AppEnv, name: string, source = "web", size = 0) {
  const now = Date.now();
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = randomId();
    const key = objectKey(id, name, now, source, size);
    const result = await env.DB.prepare(
      "INSERT OR IGNORE INTO object_keys(id,object_key,started) SELECT ?,?,? WHERE NOT EXISTS (SELECT 1 FROM files WHERE id=?)",
    )
      .bind(id, key, now, id)
      .run();
    if (result.meta.changes) return { id, key };
  }
  throw new Error("Could not allocate a file id");
}

export async function keyFor(env: AppEnv, id: string) {
  const key = await env.DB.prepare("SELECT object_key FROM object_keys WHERE id=?")
    .bind(id)
    .first<string>("object_key");
  return key ?? `files/${id}`;
}

export async function purgeExpired(env: AppEnv): Promise<void> {
  await ensureSchema(env);
  const now = Date.now();
  for (;;) {
    const page = await env.DB.prepare(
      "SELECT files.id, object_key FROM files LEFT JOIN object_keys USING(id) WHERE expires_at <= ? LIMIT 50",
    )
      .bind(now)
      .all<{ id: string; object_key: string | null }>();
    const ids = page.results.map((row) => row.id);
    if (!ids.length) break;
    await env.BUCKET.delete(page.results.map((row) => row.object_key ?? `files/${row.id}`));
    const placeholders = ids.map(() => "?").join(", ");
    await env.DB.prepare(`DELETE FROM files WHERE id IN (${placeholders})`)
      .bind(...ids)
      .run();
    if (ids.length < 50) break;
  }
  await env.DB.prepare(
    "DELETE FROM object_keys WHERE started < ? AND NOT EXISTS (SELECT 1 FROM files WHERE files.id=object_keys.id)",
  )
    .bind(now - 8 * 86400000)
    .run();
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
