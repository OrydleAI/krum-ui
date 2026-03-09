"use client";

import React, { isValidElement } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

interface MarkdownContentProps {
  content: string;
  className?: string;
}

export const MarkdownContent = React.memo<MarkdownContentProps>(
  ({ content, className = "" }) => {
    return (
      <div className={`max-w-full min-w-0 text-xs leading-relaxed ${className}`}>
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            code({ node, inline, className, children, ...props }: any) {
              const match = /language-(\w+)/.exec(className || "");
              return !inline && match ? (
                <SyntaxHighlighter
                  style={oneDark as any}
                  language={match[1]}
                  PreTag="div"
                  className="rounded-sm text-xs max-w-full overflow-x-auto"
                  customStyle={{
                    margin: 0,
                    maxWidth: "100%",
                  }}
                >
                  {String(children).replace(/\n$/, "")}
                </SyntaxHighlighter>
              ) : (
                <code className="bg-muted px-1 py-0.5 rounded-sm text-xs font-mono border break-words" {...props}>
                  {children}
                </code>
              );
            },
            pre({ children }: any) {
              return <div className="my-1.5 max-w-full overflow-x-auto">{children}</div>;
            },
            a({ href, children }: any) {
              return (
                <a
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline font-medium"
                >
                  {children}
                </a>
              );
            },
            blockquote({ children }: any) {
              return (
                <blockquote className="border-l-2 border-primary pl-3 py-0.5 bg-muted/50 italic my-1">
                  {children}
                </blockquote>
              );
            },
            ul({ children }: any) {
              return <ul className="list-disc pl-4 my-1">{children}</ul>;
            },
            ol({ children }: any) {
              return <ol className="list-decimal pl-4 my-1">{children}</ol>;
            },
            li({ children }: any) {
              return <li style={{ margin: "0 0 3px 0", lineHeight: "1.5" }}>{children}</li>;
            },
            table({ children }: any) {
              return (
                <div className="overflow-x-auto my-1.5 border border-border">
                  <table className="w-full border-collapse text-xs">{children}</table>
                </div>
              );
            },
            th({ children }: any) {
              return (
                <th className="bg-muted font-semibold text-left px-2.5 py-1 border-b border-r border-border last:border-r-0">
                  {children}
                </th>
              );
            },
            td({ children }: any) {
              return (
                <td className="px-2.5 py-1 border-b border-r border-border last:border-r-0">
                  {children}
                </td>
              );
            },
            h1({ children }: any) {
              return <h1 className="text-sm font-bold mt-2.5 mb-0.5 first:mt-0">{children}</h1>;
            },
            h2({ children }: any) {
              return <h2 className="text-sm font-semibold mt-2 mb-0.5 first:mt-0">{children}</h2>;
            },
            h3({ children }: any) {
              return <h3 className="text-xs font-semibold mt-1.5 mb-0.5 first:mt-0">{children}</h3>;
            },
            h4({ children }: any) {
              return <h4 className="text-xs font-semibold mt-1 mb-0 first:mt-0">{children}</h4>;
            },
            h5({ children }: any) {
              return <h5 className="text-xs font-semibold mt-1 mb-0 first:mt-0">{children}</h5>;
            },
            h6({ children }: any) {
              return <h6 className="text-xs font-semibold mt-1 mb-0 first:mt-0">{children}</h6>;
            },
            p({ children }: any) {
              // Suppress empty paragraphs — blank lines in LLM output become
              // empty <p> tags that have height due to line-height alone.
              const hasContent = React.Children.toArray(children).some(
                (child) => (typeof child === "string" ? child.trim().length > 0 : isValidElement(child)),
              );
              if (!hasContent) return null;
              return <p className="mt-0 mb-1.5 leading-relaxed last:mb-0">{children}</p>;
            },
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    );
  },
);

MarkdownContent.displayName = "MarkdownContent";
