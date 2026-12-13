import { useState } from 'react';
import { Check, Link2, Mail, MessageCircle, Share2 } from 'lucide-react';

interface ShareActionsProps {
  title: string;
  url?: string;
  summary?: string | null;
  heading?: string;
  compact?: boolean;
}

function resolveShareUrl(pathOrUrl?: string): string {
  const siteBase = (
    (import.meta.env.VITE_SITE_URL as string | undefined) || 'https://tslsustainability.com'
  ).replace(/\/$/, '');

  if (pathOrUrl && /^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    if (pathOrUrl) {
      return `${window.location.origin}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
    }
    return window.location.href;
  }
  return pathOrUrl
    ? `${siteBase}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`
    : siteBase;
}

/**
 * Plain-URL sharing controls (Copy Link, LinkedIn, X, WhatsApp, Email).
 * Zero third-party scripts or tracking SDKs.
 */
export function ShareActions({
  title,
  url,
  summary,
  heading = 'Share',
  compact = false,
}: ShareActionsProps) {
  const [copied, setCopied] = useState(false);
  const [liveMessage, setLiveMessage] = useState('');

  const shareUrl = resolveShareUrl(url);
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(title);
  const emailBody = encodeURIComponent(
    [title, summary?.trim() || '', shareUrl].filter(Boolean).join('\n\n')
  );
  const whatsappText = encodeURIComponent(`${title}\n${shareUrl}`);

  const linkedInHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
  const xHref = `https://twitter.com/intent/tweet?url=${encodedUrl}&text=${encodedTitle}`;
  const whatsappHref = `https://wa.me/?text=${whatsappText}`;
  const emailHref = `mailto:?subject=${encodedTitle}&body=${emailBody}`;

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setLiveMessage('Link copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setLiveMessage(`Share link: ${shareUrl}`);
    }
  }

  const buttonClass = compact
    ? 'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#0C6460]/50 hover:bg-[#EFFDFC] hover:text-[#024526]'
    : 'inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#0C6460]/50 hover:bg-[#EFFDFC] hover:text-[#024526]';

  return (
    <div className="space-y-2.5">
      <div aria-live="polite" className="visually-hidden">
        {liveMessage}
      </div>

      {heading ? (
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-slate-500 uppercase">
          <Share2 className="h-3.5 w-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
          {heading}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void handleCopyLink()} className={buttonClass}>
          {copied ? (
            <Check className="h-4 w-4 text-[#024526]" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Link2 className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
          )}
          <span>{copied ? 'Link Copied' : 'Copy Link'}</span>
        </button>

        <a
          href={linkedInHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Share ${title} on LinkedIn`}
          className={buttonClass}
        >
          <span>LinkedIn</span>
        </a>

        <a
          href={xHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Share ${title} on X`}
          className={buttonClass}
        >
          <span>X</span>
        </a>

        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Share ${title} on WhatsApp`}
          className={buttonClass}
        >
          <MessageCircle className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
          <span>WhatsApp</span>
        </a>

        <a href={emailHref} aria-label={`Share ${title} by email`} className={buttonClass}>
          <Mail className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
          <span>Email</span>
        </a>
      </div>
    </div>
  );
}
