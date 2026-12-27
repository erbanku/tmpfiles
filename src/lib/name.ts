export function safeName(input: string | undefined): string {
  const base = (input ?? "file").split(/[/\\]/).pop() ?? "file";
  const cleaned = base
    .replace(/[^\w.\- ()[\]]+/g, "_")
    .replace(/^\.+/, "")
    .slice(0, 180)
    .trim();
  return cleaned || "file";
}

export function asciiFilename(name: string): string {
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_");
  return ascii || "file";
}

export async function anonymousName(name: string) {
  const extension = name.match(/^[\s\S]+(\.[a-z0-9]{1,12})$/i)?.[1] ?? "";
  const digest = await crypto.subtle.digest("SHA-256", crypto.getRandomValues(new Uint8Array(32)));
  return Array.from(new Uint8Array(digest, 0, 8), byte => byte.toString(16).padStart(2, "0")).join("") + extension;
}
