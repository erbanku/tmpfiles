export const PREVIEW_BYTES = 512 * 1024;
export const formats = {
  txt: "Plain text",
  md: "Markdown",
  js: "JavaScript",
  ts: "TypeScript",
  py: "Python",
  json: "JSON",
  sh: "Bash",
  html: "HTML",
  css: "CSS",
  sql: "SQL",
  swift: "Swift",
  go: "Go",
  rs: "Rust",
  java: "Java",
  c: "C",
  cpp: "C++",
  cs: "C#",
  yaml: "YAML",
  xml: "XML",
  php: "PHP",
  rb: "Ruby",
  kt: "Kotlin",
  diff: "Diff",
};
export type Format = keyof typeof formats;
export type TextMode = "auto" | Format;

export function textFormat(name: string, mime: string): Format | undefined {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  if (Object.hasOwn(formats, ext)) return ext as Format;
  if (mime === "text/markdown" || ext === "markdown") return "md";
  if (mime === "application/json") return "json";
  if (mime.startsWith("text/")) return "txt";
}

export function detectFormat(text: string): Format {
  const sample = text.trimStart().slice(0, 16384);
  if (/^[{\[]/.test(sample)) {
    try {
      JSON.parse(sample);
      return "json";
    } catch {
      /* A snippet can be incomplete. */
    }
  }
  if (
    /^ {0,3}(?:```|~~~|#{1,6}\s|>\s|[-*+]\s|\d+\.\s)|^.+\n(?:={3,}|-{3,})\s*$|^[ \t]*\|[ \t]*:?-{3,}|^:?-{3,}:?[ \t]*\|/m.test(
      sample,
    )
  )
    return "md";
  if (/^(?:#!.*\b(?:ba|z)?sh\b|(?:curl|echo|export\s+\w+=\S*|sudo|npm|pnpm|git)\s)/.test(sample)) return "sh";
  if (/^import (UIKit|SwiftUI|Foundation)\b/m.test(sample)) return "swift";
  if (
    /^(?:async\s+)?def\s+\w+\(|^from [\w.]+ import |^import \w+\s*$|^print\(|^if __name__|^class \w+.*:\s*$/m.test(
      sample,
    )
  )
    return "py";
  if (
    /^(?:export )?(?:interface|type|enum)\s+\w+|\b(?:const|let|var)\s+\w+\s*:\s*\w+|:\s*(?:string|number|boolean)\b/m.test(
      sample,
    )
  )
    return "ts";
  if (
    /^(?:(?:export|async|default)\s+)*(?:function\s+|(?:const|var|let)\s+\w+\s*=|import .* from |console\.|document\.)|=>\s*[{(]/m.test(
      sample,
    )
  )
    return "js";
  if (/^(?:SELECT\s.+\sFROM\b|INSERT INTO |UPDATE .+ SET |CREATE TABLE |DELETE FROM )/i.test(sample)) return "sql";
  if (/^<\?xml/i.test(sample)) return "xml";
  if (/^<(?:!doctype html|[a-z][\w-]*(?:\s|>))/i.test(sample)) return "html";
  if (/^package \w+\s*\n|^func \w+\(.*\)\s*\{/m.test(sample)) return "go";
  if (/^(?:pub )?fn \w+\(/m.test(sample)) return "rs";
  if (/^#include\s*</m.test(sample)) return "cpp";

  if (/^\S[^{}\n]*\{\s*[\w-]+:\s*[^;]+;/m.test(sample)) return "css";
  if (/^diff --git /m.test(sample)) return "diff";
  if (/^(?:public )?(?:final )?class \w+.*\{|^import java\./m.test(sample)) return "java";
  if (/^<\?php/.test(sample)) return "php";
  if (
    /\*\*[^*\n]+\*\*|__[^_\n]+__|\[[^\]\n]{1,500}\]\([^)\n]+\)|`[^`\n]+`|~~[^~\n]+~~|(?:^|\s)\*[^*\n]+\*/m.test(sample)
  )
    return "md";
  return "txt";
}
