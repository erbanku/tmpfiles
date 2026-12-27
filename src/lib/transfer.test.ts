import { expect, it } from "vitest";
import { receiverPrompt, senderPrompt } from "./transfer";
import { reserve } from "../../worker/store";
import type { AppEnv } from "../../worker/env";

it("does not share owner data with a receiver", () => {
  const file = { name: "notes.pdf", download: "https://example.com/d/aaaa", size: 12, delete_url: "private" };
  const text = receiverPrompt([file]);
  expect(text).toContain(file.download);
  expect(text).not.toContain("private");
  expect(senderPrompt("https://example.com")).toContain("https://example.com/api/v1/upload");
});

it("retries a reserved file ID without overwriting the first key", async () => {
  const attempts: string[] = [];
  const env = {
    DB: {
      prepare: () => ({
        bind: (id: string) => {
          attempts.push(id);
          return { run: async () => ({ meta: { changes: attempts.length === 1 ? 0 : 1 } }) };
        },
      }),
    },
  } as unknown as AppEnv;
  const { id, key } = await reserve(env, "test.txt");
  expect(attempts).toHaveLength(2);
  expect(id).not.toBe(attempts[0]);
  expect(key.endsWith(id + "_test.txt")).toBe(true);
});

it.each(["en", "zh-CN", "it"] as const)("uses a dated temporary directory for both %s prompts", (lang) => {
  const files = Array.from({ length: 7 }, (_, i) => ({
    name: `${i + 1}.jpg`,
    download: `https://example.com/d/${i}`,
    size: 100 + i,
  }));
  const receive = receiverPrompt(files, lang);
  const send = senderPrompt("https://example.com", lang);
  for (const prompt of [receive, send]) {
    expect(prompt).toContain("001, 002, 003".replaceAll(", ", lang === "zh-CN" ? "、" : ", "));
    expect(prompt).toContain("SSH");
    expect(prompt).toContain(
      lang === "zh-CN" ? "立即开始处理" : lang === "it" ? "Inizia subito" : "Start work immediately",
    );
    expect(prompt).not.toMatch(/Do not execute the files|Report the saved paths|12e9266aba9850ee/);
    expect(prompt).toContain("~/.tmp/tmpfiles/YYYY-MM-DD/");
    expect(prompt).toContain("/tmp/tmpfiles/YYYY-MM-DD/");
    expect(prompt.match(/tmpfiles\/YYYY-MM-DD\//g)).toHaveLength(2);
    expect(prompt).not.toMatch(/current workspace|当前工作区|cartella di lavoro|20\d\d-\d\d-\d\d/);
  }
  expect(send).toContain(receive.split("\n")[0]);
  expect(send).toContain("“tmpfiles”");
  expect(send).toContain("“use tmpfiles”");
  expect(send).toContain(lang === "zh-CN" ? "局域网" : "LAN");
  expect(send).toContain(
    lang === "zh-CN" ? "自动使用 tmpfiles" : lang === "it" ? "automaticamente tmpfiles" : "automatically use tmpfiles",
  );
  expect(send.split("\n")).toHaveLength(7);
  expect(
    receive
      .split("\n")
      .slice(1)
      .map((line) => JSON.parse(line)),
  ).toEqual(files.map(({ name, download, size }) => ({ name, download, bytes: size })));
});
