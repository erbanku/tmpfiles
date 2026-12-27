import { describe, expect, it } from "vitest";
import { curlDownloadCommand, curlUploadCommand } from "./format";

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


it("leaves an unquoted file argument ready for shell completion", () => {
  expect(curlUploadCommand("https://tmpfiles.erbanku.com", "permanent", true)).toBe(
    "curl https://tmpfiles.erbanku.com --url-query 'expire=permanent' --url-query anonymize=1 -T ",
  );
});


it("uses short default file and text commands", () => {
  const origin = "https://tmpfiles.erbanku.com";
  expect(curlUploadCommand(origin, 3600, false)).toBe("curl https://tmpfiles.erbanku.com -T ");
  expect(curlUploadCommand(origin, 3600, false, "txt")).toBe(
    `curl https://tmpfiles.erbanku.com/api/v1/upload/raw/note.txt -d "your text content"`,
  );
});
