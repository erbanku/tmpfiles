import { isValidElement, memo, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { common, createLowlight } from "lowlight";
import { CopyBlock } from "./Copy";
import { useLanguage } from "./i18n";
import type { Format } from "./lib/text";
import "./text-preview.css";

const syntax = createLowlight(common);
type Nodes = ReturnType<typeof syntax.highlight>["children"];
function tokens(nodes: Nodes): ReactNode {
  return nodes.map((node, i) =>
    node.type === "text" ? (
      node.value
    ) : node.type === "element" ? (
      <span
        key={i}
        className={Array.isArray(node.properties.className) ? node.properties.className.join(" ") : undefined}
      >
        {tokens(node.children)}
      </span>
    ) : null,
  );
}

function Code({ text, language }: { text: string; language?: string }) {
  const { t } = useLanguage();
  let highlighted: ReactNode;
  if (text.length <= 50000) {
    const tree =
      language && syntax.registered(language)
        ? syntax.highlight(language, text)
        : !language && text.length < 8000
          ? syntax.highlightAuto(text, {
              subset: [
                "javascript",
                "python",
                "json",
                "bash",
                "sql",
                "css",
                "xml",
                "java",
                "go",
                "rust",
                "typescript",
                "swift",
              ],
            })
          : null;
    if (tree) highlighted = tokens(tree.children);
  }
  return (
    <CopyBlock wrap label={t("Copy code")} highlighted={highlighted}>
      {text}
    </CopyBlock>
  );
}

function Preview({ text, format }: { text: string; format: Format }) {
  if (format !== "md") return <Code text={text} language={format === "sh" ? "bash" : format} />;
  return (
    <div className="markdown-preview">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          pre({ children }) {
            if (!isValidElement<{ className?: string; children?: ReactNode }>(children)) return <pre>{children}</pre>;
            const language = children.props.className?.match(/language-([\w+#-]+)/)?.[1]?.toLowerCase();
            return <Code language={language} text={String(children.props.children ?? "").replace(/\n$/, "")} />;
          },
          img: ({ alt }) => <span>{alt}</span>,
          a: ({ href, children }) =>
            href && /^https?:\/\//i.test(href) ? (
              <a href={href} rel="noopener noreferrer nofollow" target="_blank">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table>{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}
export default memo(Preview);
