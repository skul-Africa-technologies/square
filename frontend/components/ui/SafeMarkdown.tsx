"use client";

import { Fragment } from "react";

function isSafeUrl(url: string): boolean {
  try {
    const parsed = new URL(url, "https://example.com");
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function parseInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)]+)\))/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    if (match[2]) {
      nodes.push(<strong key={nodes.length}>{parseInline(match[2])}</strong>);
    } else if (match[3]) {
      nodes.push(<em key={nodes.length}>{parseInline(match[3])}</em>);
    } else if (match[4] && match[5] && isSafeUrl(match[5])) {
      nodes.push(
        <a
          key={nodes.length}
          href={match[5]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-blue underline"
        >
          {parseInline(match[4])}
        </a>
      );
    } else {
      nodes.push(match[0]);
    }
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes.length ? nodes : [text];
}

export function SafeMarkdown({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: React.ReactNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const headingMatch = line.match(/^(#{1,3})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = parseInline(headingMatch[2]);
      if (level === 1) blocks.push(<h3 key={blocks.length} className="mt-3 text-base font-semibold">{content}</h3>);
      else if (level === 2) blocks.push(<h4 key={blocks.length} className="mt-2 text-sm font-semibold">{content}</h4>);
      else blocks.push(<h5 key={blocks.length} className="mt-2 text-sm font-medium">{content}</h5>);
      i += 1;
      continue;
    }
    if (/^[-*]\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(<li key={items.length}>{parseInline(lines[i].replace(/^[-*]\s+/, ""))}</li>);
        i += 1;
      }
      blocks.push(<ul key={blocks.length} className="mt-2 list-disc space-y-1 pl-5 text-sm">{items}</ul>);
      continue;
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: React.ReactNode[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(<li key={items.length}>{parseInline(lines[i].replace(/^\d+\.\s+/, ""))}</li>);
        i += 1;
      }
      blocks.push(<ol key={blocks.length} className="mt-2 list-decimal space-y-1 pl-5 text-sm">{items}</ol>);
      continue;
    }
    const paraLines: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,3})\s+/.test(lines[i]) && !/^[-*]\s+/.test(lines[i]) && !/^\d+\.\s+/.test(lines[i])) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p key={blocks.length} className="mt-2 whitespace-pre-wrap break-words text-sm text-text/90">
        {parseInline(paraLines.join("\n"))}
      </p>
    );
  }
  return <div>{blocks}</div>;
}