import { useEffect, useState } from 'react';
import { ExternalLink, Play } from 'lucide-react';

interface LiteYouTubeEmbedProps {
  videoId: string;
  title: string;
  posterUrl?: string;
}

/**
 * Lite-loaded YouTube embed: renders a static thumbnail and accessible play button first,
 * loading the privacy-enhanced youtube-nocookie iframe only after explicit user interaction.
 */
export function LiteYouTubeEmbed({ videoId, title, posterUrl }: LiteYouTubeEmbedProps) {
  const [activated, setActivated] = useState(false);
  const [thumbFallback, setThumbFallback] = useState(false);

  useEffect(() => {
    setActivated(false);
    setThumbFallback(false);
  }, [videoId]);

  const thumbnailSrc =
    posterUrl ||
    (thumbFallback
      ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      : `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg`);

  const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;

  return (
    <div className="space-y-3">
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
        {activated ? (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`}
            title={title}
            width={960}
            height={540}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        ) : (
          <button
            type="button"
            onClick={() => setActivated(true)}
            aria-label={`Play video: ${title}`}
            className="group relative flex h-full w-full items-center justify-center text-left focus-visible:outline-offset-[-3px]"
          >
            <img
              src={thumbnailSrc}
              alt={title}
              width={960}
              height={540}
              loading="lazy"
              decoding="async"
              onError={() => {
                if (!thumbFallback) setThumbFallback(true);
              }}
              className="absolute inset-0 h-full w-full object-cover opacity-85 transition-opacity duration-200 group-hover:opacity-95"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent"
            />
            <span className="relative z-10 inline-flex h-16 w-16 items-center justify-center rounded-full border border-white/40 bg-[#024526]/95 text-white shadow-lg transition-transform duration-200 motion-safe:group-hover:scale-105">
              <Play className="ml-1 h-6 w-6 fill-current" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span className="absolute right-4 bottom-4 left-4 z-10 flex items-center justify-between gap-3 text-xs font-medium text-white/95">
              <span className="truncate">{title}</span>
              <span className="shrink-0 rounded-md bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold">
                Click to load video
              </span>
            </span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <span>Video loads from YouTube (privacy-enhanced mode) only when played.</span>
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#0C6460] hover:text-[#024526] hover:underline"
        >
          Watch on YouTube
          <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}
