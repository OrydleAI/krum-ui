"use client";

import React from "react";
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
      <div className={`prose prose-sm max-w-full min-w-0 dark:prose-invert ${className}`}>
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
                  className="rounded-lg text-sm max-w-full overflow-x-auto"
                  customStyle={{
                    margin: 0,
                    maxWidth: "100%",
                  }}
                >
                  {String(children).replace(/\n$/, "")}
                </SyntaxHighlighter>
              ) : (
                <code className="bg-muted px-1.5 py-1 rounded text-sm font-mono border break-words" {...props}>
                  {children}
                </code>
              );
            },
            pre({ children }: any) {
              return <div className="my-4 max-w-full overflow-x-auto">{children}</div>;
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
                <blockquote className="border-l-4 border-primary pl-4 py-2 bg-muted/50 rounded-r-md italic my-4">
                  {children}
                </blockquote>
              );
            },
            ul({ children }: any) {
              return <ul className="list-disc pl-6 my-4 space-y-2">{children}</ul>;
            },
            ol({ children }: any) {
              return <ol className="list-decimal pl-6 my-4 space-y-2">{children}</ol>;
            },
            table({ children }: any) {
              return (
                <div className="overflow-x-auto my-6 border border-border rounded-md">
                  <table className="w-full border-collapse text-sm">{children}</table>
                </div>
              );
            },
            th({ children }: any) {
              return (
                <th className="bg-muted font-semibold text-left px-4 py-3 border-b border-r border-border last:border-r-0">
                  {children}
                </th>
              );
            },
            td({ children }: any) {
              return (
                <td className="px-4 py-3 border-b border-r border-border last:border-r-0">
                  {children}
                </td>
              );
            },
            h1({ children }: any) {
              return <h1 className="text-3xl font-bold mt-8 mb-4 first:mt-0">{children}</h1>;
            },
            h2({ children }: any) {
              return <h2 className="text-2xl font-semibold mt-6 mb-3 first:mt-0">{children}</h2>;
            },
            h3({ children }: any) {
              return <h3 className="text-xl font-semibold mt-5 mb-3 first:mt-0">{children}</h3>;
            },
            h4({ children }: any) {
              return <h4 className="text-lg font-semibold mt-4 mb-2 first:mt-0">{children}</h4>;
            },
            h5({ children }: any) {
              return <h5 className="text-base font-semibold mt-4 mb-2 first:mt-0">{children}</h5>;
            },
            h6({ children }: any) {
              return <h6 className="text-sm font-semibold mt-3 mb-2 first:mt-0">{children}</h6>;
            },
            p({ children }: any) {
              return <p className="mb-4 leading-relaxed last:mb-0">{children}</p>;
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
