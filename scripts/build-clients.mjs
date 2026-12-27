// Regenerate the signed files on macOS with Cherri 3 and Apple Shortcuts.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../public/", import.meta.url));
const source = readFileSync(new URL("./upload.cherri", import.meta.url), "utf8");
const dir = mkdtempSync(join(tmpdir(), "tmpfiles-clients-"));
try {
  for (const [host, slug, name] of [
    ["tmpfiles.erbanku.com", "tmpfiles", "Upload to tmpfiles"],
    ["tmpfiles.voltbox.dev", "tmpfiles-voltbox", "Upload to tmpfiles VoltBox"],
  ]) {
    const origin = "https://" + host;
    const workflow = source.replaceAll("__ORIGIN__", origin).replace("__NAME__", name);
    writeFileSync(join(dir, "upload.cherri"), workflow);
    execFileSync(process.env.CHERRI || "cherri", ["upload.cherri", "--skip-sign", "--derive-uuids"], {
      cwd: dir,
      stdio: "inherit",
    });
    const input = join(dir, name + "_unsigned.shortcut");
    const output = join(dir, slug + ".shortcut");
    execFileSync("plutil", ["-lint", input]);
    execFileSync("shortcuts", ["sign", "--mode", "anyone", "--input", input, "--output", output], { stdio: "inherit" });
    const config = {
      Version: "16.1.0",
      Name: host + " (Permanent)",
      DestinationType: "ImageUploader, TextUploader, FileUploader",
      RequestMethod: "POST",
      RequestURL: origin + "/api/v1/upload?client=sharex&json",
      Headers: { Accept: "application/json" },
      Body: "MultipartFormData",
      Arguments: { expire: "permanent" },
      FileFormName: "file",
      URL: "{json:data.download}",
      ErrorMessage: "{json:error}",
    };
    for (const folder of ["ShareX", "Shortcuts"]) mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, "ShareX", slug + ".sxcu"), JSON.stringify(config, null, 2) + "\n");
    writeFileSync(join(root, "Shortcuts", slug + ".shortcut"), readFileSync(output));
    chmodSync(join(root, "Shortcuts", slug + ".shortcut"), 0o644);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
