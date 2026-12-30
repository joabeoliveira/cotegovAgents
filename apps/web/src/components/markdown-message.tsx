"use client";

import { memo } from "react";
import ReactMarkdown, {
  defaultUrlTransform,
  type Components,
} from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import styles from "./markdown-message.module.css";

interface MarkdownMessageProps {
  content: string;
  className?: string;
}

const SAFE_URL_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

function safeUrlTransform(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("#") || trimmed.startsWith("/")) {
    return defaultUrlTransform(trimmed);
  }
  try {
    const parsed = new URL(trimmed, "https://cotegov.local");
    if (!SAFE_URL_PROTOCOLS.has(parsed.protocol)) {
      return "";
    }
  } catch {
    return "";
  }
  return defaultUrlTransform(trimmed);
}

const MARKDOWN_COMPONENTS: Components = {
  a: ({ href, children, ...props }) => {
    const safeHref = href ? safeUrlTransform(href) : "";
    if (!safeHref) {
      return <span>{children}</span>;
    }
    const isAnchor = safeHref.startsWith("#");
    return (
      <a
        {...props}
        href={safeHref}
        rel={isAnchor ? undefined : "noreferrer noopener"}
        target={isAnchor ? undefined : "_blank"}
      >
        {children}
      </a>
    );
  },
  table: ({ children, ...props }) => (
    <div className={styles.tableWrap}>
      <table {...props}>{children}</table>
    </div>
  ),
};

export const MarkdownMessage = memo(function MarkdownMessage({
  content,
  className,
}: MarkdownMessageProps) {
  return (
    <div
      className={
        className ? `${styles.markdownBody} ${className}` : styles.markdownBody
      }
    >
      <ReactMarkdown
        components={MARKDOWN_COMPONENTS}
        rehypePlugins={[rehypeSanitize]}
        remarkPlugins={[remarkGfm]}
        urlTransform={safeUrlTransform}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
