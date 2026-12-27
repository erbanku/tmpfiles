import { it, expect } from "vitest";
import { splitLocalePath, withLocalePrefix } from "./locale";
import { messages } from "../messages";
import { germanMessages } from "../messages.de";
import { localizedDuration, preferred, translate } from "../i18n";
import { senderPrompt, receiverPrompt } from "./transfer";
it("chooses the first supported browser language and falls back to English", () => {
  expect(preferred(["fr", "it-IT", "en"])).toBe("it");
  expect(preferred(["zh-Hans", "it"])).toBe("zh-CN");
  expect(preferred(["en-US", "zh"])).toBe("en");
  expect(preferred(["fr"])).toBe("en");
});
it("localizes prompts without changing commands and file URLs", () => {
  for (const lang of ["en", "it", "zh-CN", "de", "ug"] as const) {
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

it("supports Uyghur routes and preserves translation placeholders", () => {
  expect(splitLocalePath("/ug")).toEqual({ prefix: "/ug", locale: "ug", path: "/" });
  expect(splitLocalePath("/ug/docs").path).toBe("/docs");
  expect(preferred(["ug-CN", "en"])).toBe("ug");
  for (const key of Object.keys(messages)) {
    const translated = translate("ug", key);
    expect(translated).toMatch(/\p{Script=Arabic}/u);
    expect(translated.match(/\{\w+\}/g)).toEqual(key.match(/\{\w+\}/g));
  }
});

it("uses Uyghur units for the upload lifetime and countdown", () => {
  const time = localizedDuration("ug", "1h", true);
  expect(translate("ug", "Your files will be available for {time}.", { time }))
    .toBe("ھۆججەتلىرىڭىز 1 سائەت ساقلىنىدۇ.");
  expect(localizedDuration("ug", "2d 3h 4m 5s")).toBe("2 كۈن 3 سائەت 4 مىنۇت 5 سېكۇنت");
});
