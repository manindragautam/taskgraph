import { useMemo } from "react";
import { marked } from "marked";

function escapeHtml(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function MarkdownView({ content }: { content: string }) {
  const html = useMemo(() => {
    if (!content.trim()) return "";
    // Escape raw HTML tags before parsing Markdown so local notes render safely
    return marked.parse(escapeHtml(content), { async: false }) as string;
  }, [content]);

  if (!content.trim()) {
    return <span style={{ color: "var(--text-dim)" }}>No content yet.</span>;
  }

  return (
    <div
      className="markdown-body"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
