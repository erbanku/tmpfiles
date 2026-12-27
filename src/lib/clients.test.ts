/// <reference types="node" />
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { objectKey, uploadSource } from "../../worker/store";

it.each([
  ["tmpfiles", "tmpfiles.erbanku.com"],
  ["tmpfiles-voltbox", "tmpfiles.voltbox.dev"],
])("ships matching client downloads for %s", (slug, host) => {
  const config = JSON.parse(readFileSync("public/ShareX/" + slug + ".sxcu", "utf8"));
  expect(config.RequestURL).toBe("https://" + host + "/api/v1/upload?client=sharex&json");
  expect(config.Arguments.expire).toBe("permanent");
  expect(config.FileFormName).toBe("file");
  expect(config.URL).toBe("{json:data.download}");
  expect(
    readFileSync("public/Shortcuts/" + slug + ".shortcut")
      .subarray(0, 4)
      .toString(),
  ).toBe("AEA1");
});
it.each([
  ["sharex", "ShareX/"],
  ["shortcuts", "Shortcuts/"],
  ["../unsafe", ""],
  ["web", ""],
])("only permits fixed folders for %s", (source, folder) => {
  expect(objectKey("1234", "demo.jpg", Date.UTC(2026, 11, 26), uploadSource(source))).toBe(
    folder + "2026/12/26/1234_demo.jpg",
  );
});
