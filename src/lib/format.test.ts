import { describe, expect, it } from "vitest";
import { curlDownloadCommand } from "./format";

describe("curlDownloadCommand", () => {
  it("saves the download under the same filename", () => {
    expect(
      curlDownloadCommand("notes.pdf", "https://tmpfiles.erbanku.com/dl/abc/notes.pdf"),
    ).toBe("curl -fsSL -o 'notes.pdf' 'https://tmpfiles.erbanku.com/dl/abc/notes.pdf'");
  });

  it("quotes spaces and apostrophes for a shell", () => {
    expect(curlDownloadCommand("it's a file.txt", "https://example.com/a b")).toBe(
      "curl -fsSL -o 'it'\\''s a file.txt' 'https://example.com/a b'",
    );
  });
});
