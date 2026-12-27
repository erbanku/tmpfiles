import { it, expect } from "vitest";
import { splitLocalePath, withLocalePrefix } from "./locale";
import { messages } from "../messages";
import { germanMessages } from "../messages.de";
import { preferred, translate } from "../i18n";
import { senderPrompt, receiverPrompt } from "./transfer";
it("chooses the first supported browser language and falls back to English", () => {
  expect(preferred(["fr", "it-IT", "en"])).toBe("it");
  expect(preferred(["zh-Hans", "it"])).toBe("zh-CN");
  expect(preferred(["en-US", "zh"])).toBe("en");
  expect(preferred(["fr"])).toBe("en");
});
it("localizes prompts without changing commands and file URLs", () => {
  for (const lang of ["en", "it", "zh-CN", "de"] as const) {
    expect(translate(lang, "{n} files", { n: 5 })).toContain("5");
    expect(senderPrompt("https://test.invalid", lang)).toContain(
      "-F expire=permanent 'https://test.invalid/api/v1/upload'",
    );
    expect(receiverPrompt([{ name: "a.pdf", size: 1, download: "https://test.invalid/d/123" }], lang)).toContain(
      "https://test.invalid/d/123",
    );
  }
});

it("uses explicit language prefixes without interpreting existing routes as locales", () => {
  expect(splitLocalePath("/en")).toEqual({ prefix: "/en", locale: "en", path: "/" });
  expect(splitLocalePath("/it/terms").locale).toBe("it");
  expect(splitLocalePath("/de/7d")).toEqual({ prefix: "/de", locale: "de", path: "/7d" });
  expect(splitLocalePath("/cn/").locale).toBe("zh-CN");
  expect(splitLocalePath("/deadbeefdeadbeef/test.pdf").locale).toBeUndefined();
  expect(withLocalePrefix("/de", "/")).toBe("/de");
});

it("has a German translation for every existing message", () => {
  expect(Object.keys(germanMessages).sort()).toEqual(Object.keys(messages).sort());
  expect(translate("de", "{n} files", { n: 5 })).toBe("5 Dateien");
  expect(preferred(["fr-FR", "de-AT", "en"])).toBe("de");
});
