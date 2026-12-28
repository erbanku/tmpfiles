export function fileExtension(name: string): string {
  const match = /\.(?:tar\.(?:gz|bz2|xz|zst|lz4|lzma)|[a-z0-9][a-z0-9_-]{0,63})$/i.exec(name);
  return match && match.index > 0 ? match[0] : "";
}

export function safeName(input: string | undefined): string {
  const base = (input ?? "file").split(/[/\\]/).pop() ?? "file";
  const cleaned = base
    .replace(/[^\w.\- ()[\]]+/g, "_")
    .replace(/^\.+/, "")
    .trim();
  if (cleaned.length > 180) {
    const extension = fileExtension(cleaned);
    return cleaned.slice(0, 180 - extension.length).trimEnd() + extension;
  }
  return cleaned || "file";
}

export function asciiFilename(name: string): string {
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return ascii || "file";
}

export async function anonymousName(name: string) {
  const extension = fileExtension(safeName(name));
  const digest = await crypto.subtle.digest("SHA-256", crypto.getRandomValues(new Uint8Array(32)));
  return Array.from(new Uint8Array(digest, 0, 8), byte => byte.toString(16).padStart(2, "0")).join("") + extension;
}
