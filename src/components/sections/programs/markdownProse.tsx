import React from 'react';
import { Prose } from '../../ui';

export function estimateReadingTimeMinutes(text: string | null | undefined): number {
  if (!text) return 1;
  const words = text
    .replace(/[#*_`[\]()]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 210));
}

export function extractYoutubeId(text: string): string | null {
  const match = text.match(
    /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

function renderInlineMarkdown(line: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|https?:\/\/[^\s)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${partIdx}`} className="font-semibold text-slate-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (/^https?:\/\//i.test(token)) {
      const cleanHref = token.replace(/[.,;:]+$/, '');
      const trailing = token.slice(cleanHref.length);
      nodes.push(
        <a
          key={`${keyPrefix}-a-${partIdx}`}
          href={cleanHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          {cleanHref.replace(/^https?:\/\//i, '')}
        </a>
      );
      if (trailing) nodes.push(trailing);
    }
    lastIndex = match.index + token.length;
    partIdx += 1;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

/**
 * Safe editorial renderer for structured Markdown article bodies from Supabase CMS.
 * Uses the shared Prose primitive for long-form measure, spacing, and heading anchors.
 */
export function ArticleMarkdownBody({
  body,
  skipYoutubeLines = false,
  renderYoutubeEmbed,
}: {
  body: string;
  skipYoutubeLines?: boolean;
  renderYoutubeEmbed?: (videoId: string) => React.ReactNode;
}) {
  const blocks = body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <Prose className="max-w-none">
      {blocks.map((block, idx) => {
        if (block.startsWith('## ')) {
          const text = block.slice(3).trim();
          const anchorId = text
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '');
          return (
            <h2 key={`h2-${idx}`} id={anchorId}>
              {text}
            </h2>
          );
        }

        if (block.startsWith('### ')) {
          const text = block.slice(4).trim();
          return <h3 key={`h3-${idx}`}>{text}</h3>;
        }

        const lines = block
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);

        if (lines.length > 0 && lines.every((l) => /^\d+\.\s+/.test(l))) {
          return (
            <ol key={`ol-${idx}`}>
              {lines.map((item, liIdx) => (
                <li key={`ol-${idx}-${liIdx}`}>
                  {renderInlineMarkdown(item.replace(/^\d+\.\s+/, ''), `ol-${idx}-${liIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        if (lines.length > 0 && lines.every((l) => /^[-*]\s+/.test(l))) {
          return (
            <ul key={`ul-${idx}`}>
              {lines.map((item, liIdx) => (
                <li key={`ul-${idx}-${liIdx}`}>
                  {renderInlineMarkdown(item.replace(/^[-*]\s+/, ''), `ul-${idx}-${liIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        const inlineVideoId =
          lines.length === 1 ? extractYoutubeId(lines[0]) : null;
        if (inlineVideoId) {
          if (renderYoutubeEmbed) {
            return (
              <div key={`yt-${idx}`} className="not-prose my-6">
                {renderYoutubeEmbed(inlineVideoId)}
              </div>
            );
          }
          if (skipYoutubeLines) {
            return null;
          }
        }

        return <p key={`p-${idx}`}>{renderInlineMarkdown(block, `p-${idx}`)}</p>;
      })}
    </Prose>
  );
}
