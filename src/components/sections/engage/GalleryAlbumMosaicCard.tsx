import { ArrowRight, Calendar, Images, MapPin } from 'lucide-react';
import type { GalleryAlbumRow, GalleryMediaRow } from '../../../context/CmsContext';
import { formatDate, formatNumber } from '../../../lib/format';
import { Badge } from '../../ui';
import { isPosterMedia } from './engageUtils';

interface GalleryAlbumMosaicCardProps {
  album: GalleryAlbumRow;
  photos: GalleryMediaRow[];
  onSelect: (slug: string) => void;
}

export function GalleryAlbumMosaicCard({
  album,
  photos,
  onSelect,
}: GalleryAlbumMosaicCardProps) {
  const previewItems = (() => {
    const list: { url: string; alt: string; poster: boolean }[] = [];
    const seen = new Set<string>();

    if (album.cover_image_url) {
      const matching = photos.find((p) => p.image_url === album.cover_image_url);
      list.push({
        url: album.cover_image_url,
        alt: matching?.alt_text || album.title,
        poster: matching ? isPosterMedia(matching) : false,
      });
      seen.add(album.cover_image_url);
    }

    for (const p of photos) {
      if (list.length >= 3) break;
      if (seen.has(p.image_url)) continue;
      seen.add(p.image_url);
      list.push({
        url: p.image_url,
        alt: p.alt_text || p.title || album.title,
        poster: isPosterMedia(p),
      });
    }
    return list;
  })();

  const photoCountLabel = `${formatNumber(photos.length)} ${
    photos.length === 1 ? 'photograph' : 'photographs'
  }`;

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-xs)] transition-[transform,box-shadow,border-color] duration-200 hover:border-[#0C6460]/45 hover:shadow-[var(--shadow-md)] motion-safe:hover:-translate-y-0.5">
      <button
        type="button"
        onClick={() => onSelect(album.slug)}
        aria-label={`Open album ${album.title} (${photoCountLabel})`}
        className="flex flex-1 touch-manipulation flex-col text-left"
      >
        {/* Cover Mosaic */}
        <div className="relative w-full bg-slate-100">
          {previewItems.length >= 3 ? (
            <div className="grid aspect-[16/10] grid-cols-3 gap-0.5 overflow-hidden bg-slate-200">
              <div className="col-span-2 overflow-hidden bg-slate-100">
                <img
                  src={previewItems[0].url}
                  alt={previewItems[0].alt}
                  width={640}
                  height={400}
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full transition-transform duration-300 motion-safe:group-hover:scale-[1.03] ${
                    previewItems[0].poster
                      ? 'bg-slate-100 object-contain p-2'
                      : 'object-cover object-top'
                  }`}
                />
              </div>
              <div className="grid grid-rows-2 gap-0.5">
                {previewItems.slice(1, 3).map((tile, idx) => (
                  <div key={`${album.id}-tile-${idx}`} className="overflow-hidden bg-slate-100">
                    <img
                      src={tile.url}
                      alt=""
                      width={320}
                      height={200}
                      loading="lazy"
                      decoding="async"
                      className={`h-full w-full transition-transform duration-300 motion-safe:group-hover:scale-[1.04] ${
                        tile.poster
                          ? 'bg-slate-100 object-contain p-1'
                          : 'object-cover object-top'
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : previewItems.length === 2 ? (
            <div className="grid aspect-[16/10] grid-cols-2 gap-0.5 overflow-hidden bg-slate-200">
              {previewItems.map((tile, idx) => (
                <div key={`${album.id}-tile-${idx}`} className="overflow-hidden bg-slate-100">
                  <img
                    src={tile.url}
                    alt={idx === 0 ? tile.alt : ''}
                    width={480}
                    height={360}
                    loading="lazy"
                    decoding="async"
                    className={`h-full w-full transition-transform duration-300 motion-safe:group-hover:scale-[1.03] ${
                      tile.poster ? 'bg-slate-100 object-contain p-2' : 'object-cover object-top'
                    }`}
                  />
                </div>
              ))}
            </div>
          ) : previewItems.length === 1 ? (
            <div className="aspect-[16/10] overflow-hidden bg-slate-100">
              <img
                src={previewItems[0].url}
                alt={previewItems[0].alt}
                width={640}
                height={400}
                loading="lazy"
                decoding="async"
                className={`h-full w-full transition-transform duration-300 motion-safe:group-hover:scale-[1.03] ${
                  previewItems[0].poster
                    ? 'bg-slate-100 object-contain p-2'
                    : 'object-cover object-top'
                }`}
              />
            </div>
          ) : (
            <div className="flex aspect-[16/10] items-center justify-center bg-[#EFFDFC] text-[#0C6460]">
              <Images className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
            </div>
          )}

          <div className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 rounded-full bg-[#0F172A]/85 px-3 py-1 text-xs font-semibold text-white tabular-nums">
            <Images className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{photoCountLabel}</span>
          </div>
        </div>

        {/* Album Metadata */}
        <div className="flex w-full flex-1 flex-col p-6">
          <div className="flex flex-wrap items-center gap-2">
            {album.category ? <Badge label={album.category} tone="teal" /> : null}
            {album.event_date ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 tabular-nums">
                <Calendar className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                {formatDate(album.event_date)}
              </span>
            ) : null}
          </div>

          <h3 className="mt-3 text-lg font-bold text-slate-900 transition-colors group-hover:text-[#0C6460]">
            {album.title}
          </h3>

          {album.description ? (
            <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
              {album.description}
            </p>
          ) : null}

          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs">
            {album.location ? (
              <span className="inline-flex min-w-0 items-center gap-1.5 text-slate-600">
                <MapPin
                  className="h-4 w-4 shrink-0 text-[#0C6460]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="truncate">{album.location}</span>
              </span>
            ) : (
              <span />
            )}

            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-[#0C6460]">
              Browse Album
              <ArrowRight
                className="h-4 w-4 transition-transform duration-200 motion-safe:group-hover:translate-x-0.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </span>
          </div>
        </div>
      </button>
    </article>
  );
}
