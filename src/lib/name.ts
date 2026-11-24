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
