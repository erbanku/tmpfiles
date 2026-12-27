import { describe, expect, it } from "vitest";
import { detectFormat, textFormat } from "./text";

describe("shared text", () => {
  it.each([
    ["Hello, world!", "txt"],
    ["今天开会，明天见。", "txt"],
    ["# Notes\n\n- [ ] send", "md"],
    ["| a | b |\n|---|---|", "md"],
    ["**ciao**", "md"],
    ["```ts\nconst x: number = 3;\n```", "md"],
    ["export const greet = () => `hello`;", "js"],
    ["const name: string = 'Ryan';", "ts"],
    ["def test():\n    print(1)", "py"],
    ["import SwiftUI\nstruct ContentView: View {}", "swift"],
    ["SELECT * FROM files WHERE id=1", "sql"],
    ['{"text":"**hello**"}', "json"],
    ["<script>alert(1)</script>", "html"],
  ])("detects %s", (sample, format) => expect(detectFormat(sample)).toBe(format));
  it("respects the chosen format after anonymization", () => {
    expect(textFormat("4787f1839f963bd5.md", "text/plain")).toBe("md");
    expect(textFormat("note.txt", "text/plain")).toBe("txt");
    expect(textFormat("note.png", "image/png")).toBeUndefined();
  });
});
