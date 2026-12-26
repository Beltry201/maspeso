import { memo } from "react";
import type { Components } from "react-markdown";
import Markdown from "react-markdown";

const components: Components = {
  h1: ({ children }) => (
    <p className="mb-1.5 mt-2.5 text-[0.95rem] font-semibold first:mt-0">
      {children}
    </p>
  ),
  h2: ({ children }) => (
    <p className="mb-1.5 mt-2.5 text-[0.95rem] font-semibold first:mt-0">
      {children}
    </p>
  ),
  h3: ({ children }) => (
    <p className="mb-1 mt-2 text-sm font-semibold first:mt-0">{children}</p>
  ),
  h4: ({ children }) => (
    <p className="mb-1 mt-2 text-sm font-medium first:mt-0">{children}</p>
  ),
  p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
  strong: ({ children }) => (
    <strong className="font-semibold text-foreground">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="mb-2 list-disc space-y-1 pl-4 last:mb-0">{children}</ul>
  ),
  ol: ({ children }) => (
    <ol className="mb-2 list-decimal space-y-1 pl-4 last:mb-0">{children}</ol>
  ),
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  a: ({ href, children }) => (
    <a
      href={href}
      className="underline underline-offset-2"
      target="_blank"
      rel="noreferrer"
    >
      {children}
    </a>
  ),
  code: ({ children, className }) => {
    const block = className?.includes("language-");
    if (block) {
      return (
        <code className="my-2 block overflow-x-auto rounded-md bg-background/80 px-2.5 py-2 font-mono text-xs">
          {children}
        </code>
      );
    }
    return (
      <code className="rounded bg-background/70 px-1 py-0.5 font-mono text-[0.85em]">
        {children}
      </code>
    );
  },
  pre: ({ children }) => <pre className="mb-2 last:mb-0">{children}</pre>,
  hr: () => <hr className="my-2.5 border-border" />,
  blockquote: ({ children }) => (
    <blockquote className="mb-2 border-l-2 border-border pl-2.5 text-muted-foreground last:mb-0">
      {children}
    </blockquote>
  ),
};

type Props = {
  children: string;
};

/**
 * Markdown compacto para burbujas del agente (no para mensajes del usuario).
 * Memorizado: escribir en el chat no vuelve a procesar los mensajes viejos.
 */
export const ChatMarkdown = memo(function ChatMarkdown({ children }: Props) {
  return (
    <div className="chat-md">
      <Markdown components={components}>{children}</Markdown>
    </div>
  );
});
