import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Images,
  MapPin,
  Search,
  Tag as TagIcon,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  CardSkeleton,
  CtaBand,
  EmptyState,
  PageHero,
  Section,
  SectionHeader,
  ButtonLink,
} from '../../components/ui';
import { GalleryAlbumMosaicCard } from '../../components/sections/engage/GalleryAlbumMosaicCard';
import { GalleryLightbox } from '../../components/sections/engage/GalleryLightbox';
import { formatTagLabel, isPosterMedia } from '../../components/sections/engage/engageUtils';
import { useCms, type GalleryMediaRow } from '../../context/CmsContext';
import { formatDate, formatNumber } from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

function getMasonryAspect(photo: GalleryMediaRow, index: number): {
  aspectClass: string;
  width: number;
  height: number;
  poster: boolean;
} {
  if (isPosterMedia(photo)) {
    return { aspectClass: 'aspect-[3/4]', width: 600, height: 800, poster: true };
  }
  const tags = (photo.tags ?? []).map((t) => t.toLowerCase());
  if (tags.includes('keynote') || tags.includes('leadership')) {
    return { aspectClass: 'aspect-[5/4]', width: 750, height: 600, poster: false };
  }
  // Subtle editorial rhythm across photography columns
  if (index % 5 === 1) {
    return { aspectClass: 'aspect-[3/2]', width: 720, height: 480, poster: false };
  }
  if (index % 5 === 3) {
    return { aspectClass: 'aspect-[4/4]', width: 640, height: 640, poster: false };
  }
  return { aspectClass: 'aspect-[4/3]', width: 640, height: 480, poster: false };
}

export function GalleryPage() {
  const { albums, media, loading } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showAllTopics, setShowAllTopics] = useState(false);
  const searchInputId = useId();
  const albumSelectId = useId();
  const photoButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const albumSlug = searchParams.get('album') || '';
  const viewMode = searchParams.get('view') || '';
  const selectedTag = searchParams.get('tag') || '';
  const query = searchParams.get('q') || '';
  const openPhotoId = searchParams.get('photo') || '';

  const activeAlbum = useMemo(
    () => (albumSlug ? albums.find((a) => a.slug === albumSlug) ?? null : null),
    [albums, albumSlug]
  );

  const isDetailMode = Boolean(activeAlbum || viewMode === 'all' || selectedTag || query.trim());

  const mediaByAlbum = useMemo(() => {
    const map = new Map<string, GalleryMediaRow[]>();
    for (const item of media) {
      const list = map.get(item.album_id);
      if (list) list.push(item);
      else map.set(item.album_id, [item]);
    }
    return map;
  }, [media]);

  const albumTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const album of albums) {
      map.set(album.id, album.title);
    }
    return map;
  }, [albums]);

  // Scope photos by selected album (or all published media)
  const scopedPhotos = useMemo(() => {
    if (activeAlbum) {
      return media.filter((item) => item.album_id === activeAlbum.id);
    }
    return media;
  }, [media, activeAlbum]);

  // Available tags within current scope with occurrence counts
  const availableTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const photo of scopedPhotos) {
      for (const rawTag of photo.tags ?? []) {
        const tag = rawTag.trim().toLowerCase();
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ tag, label: formatTagLabel(tag), count }));
  }, [scopedPhotos]);

  const DEFAULT_TOPIC_LIMIT = 6;
  const visibleTags = useMemo(() => {
    if (showAllTopics || availableTags.length <= DEFAULT_TOPIC_LIMIT) {
      return availableTags;
    }
    const base = availableTags.slice(0, DEFAULT_TOPIC_LIMIT);
    if (selectedTag && !base.some((t) => t.tag === selectedTag)) {
      const activeEntry = availableTags.find((t) => t.tag === selectedTag);
      if (activeEntry) return [...base, activeEntry];
    }
    return base;
  }, [availableTags, showAllTopics, selectedTag]);

  // Reset topic expansion when switching album scope
  useEffect(() => {
    setShowAllTopics(false);
  }, [albumSlug, viewMode]);

  const filteredPhotos = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const tagNeedle = selectedTag.trim().toLowerCase();

    return scopedPhotos.filter((item) => {
      if (tagNeedle) {
        const tags = (item.tags ?? []).map((t) => t.toLowerCase());
        if (!tags.includes(tagNeedle)) return false;
      }
      if (!needle) return true;
      const albumTitle = albumTitleById.get(item.album_id) ?? '';
      return `${item.title ?? ''} ${item.caption ?? ''} ${item.alt_text ?? ''} ${albumTitle} ${(item.tags ?? []).join(' ')}`
        .toLowerCase()
        .includes(needle);
    });
  }, [scopedPhotos, selectedTag, query, albumTitleById]);

  const lightboxIndex = useMemo(() => {
    if (!openPhotoId) return null;
    const idx = filteredPhotos.findIndex((p) => p.id === openPhotoId);
    return idx >= 0 ? idx : null;
  }, [openPhotoId, filteredPhotos]);

  const updateParams = useCallback(
    (patch: Record<string, string | null>, replace = true) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, val] of Object.entries(patch)) {
        if (!val) next.delete(key);
        else next.set(key, val);
      }
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams]
  );

  // Clear invalid tag when switching albums
  useEffect(() => {
    if (selectedTag && availableTags.length > 0 && !availableTags.some((t) => t.tag === selectedTag)) {
      updateParams({ tag: null }, true);
    }
  }, [selectedTag, availableTags, updateParams]);

  const openAlbum = useCallback(
    (slug: string) => {
      const next = new URLSearchParams();
      next.set('album', slug);
      setSearchParams(next, { replace: false });
    },
    [setSearchParams]
  );

  const openAllPhotos = useCallback(() => {
    const next = new URLSearchParams();
    next.set('view', 'all');
    setSearchParams(next, { replace: false });
  }, [setSearchParams]);

  const backToAlbums = useCallback(() => {
    setSearchParams({}, { replace: false });
  }, [setSearchParams]);

  const handleOpenLightbox = useCallback(
    (photoId: string) => {
      updateParams({ photo: photoId }, false);
    },
    [updateParams]
  );

  const handleLightboxIndexChange = useCallback(
    (nextIdx: number) => {
      const nextPhoto = filteredPhotos[nextIdx];
      if (!nextPhoto) return;
      updateParams({ photo: nextPhoto.id }, true);
    },
    [filteredPhotos, updateParams]
  );

  const handleLightboxClose = useCallback(
    (lastViewedId?: string) => {
      updateParams({ photo: null }, true);
      if (lastViewedId) {
        window.requestAnimationFrame(() => {
          photoButtonRefs.current.get(lastViewedId)?.focus();
        });
      }
    },
    [updateParams]
  );

  const heroTitle = activeAlbum
    ? activeAlbum.title
    : 'Summit, Roundtable & TSL Academy Gallery';

  const heroLede = activeAlbum
    ? activeAlbum.description ||
      'Selected photography documented at TSL Sustainability convenings and executive programmes in Accra.'
    : 'Browse official photography archives from the 1st Africa Global ESG & Sustainability Reporting Summit at Mövenpick Ambassador Hotel, executive roundtables, and TSL Academy workshops in Accra.';

  const breadcrumbs = activeAlbum
    ? [
        { label: 'Home', to: '/' },
        { label: 'Gallery', to: '/gallery' },
        { label: activeAlbum.title },
      ]
    : [{ label: 'Home', to: '/' }, { label: 'Gallery' }];

  usePageSeo({
    title: activeAlbum ? `${activeAlbum.title} — Photo Gallery` : 'Event & Summit Photo Gallery',
    description: heroLede,
    path: activeAlbum ? `/gallery?album=${encodeURIComponent(activeAlbum.slug)}` : '/gallery',
    image: activeAlbum?.cover_image_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`,
  });

  const activePhotoAlbumTitle =
    lightboxIndex !== null && filteredPhotos[lightboxIndex]
      ? albumTitleById.get(filteredPhotos[lightboxIndex].album_id) ?? null
      : null;

  return (
    <>
      <PageHero
        eyebrow="Media Archives"
        title={heroTitle}
        lede={heroLede}
        breadcrumbs={breadcrumbs}
        mediaUrl={
          activeAlbum?.cover_image_url ||
          `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`
        }
        mediaKind={
          activeAlbum?.cover_image_url &&
          isPosterMedia({
            image_url: activeAlbum.cover_image_url,
            tags: [],
            title: activeAlbum.title,
          })
            ? 'poster'
            : 'photo'
        }
        mediaAlt={
          activeAlbum
            ? activeAlbum.title
            : 'Delegates gathered at the 1st Africa Global ESG and Sustainability Reporting Summit in Accra'
        }
        actions={
          !isDetailMode && media.length > 0 ? (
            <Button
              variant="inverse"
              onClick={openAllPhotos}
              iconLeft={<Images className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Browse All Photographs ({formatNumber(media.length)})
            </Button>
          ) : isDetailMode ? (
            <Button
              variant="inverse"
              onClick={backToAlbums}
              iconLeft={<ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              All Albums ({formatNumber(albums.length)})
            </Button>
          ) : null
        }
      />

      <Section tone="plain" padding="md" container="default">
        {/* Global Archive Search & Mode Switcher */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] sm:p-5">
          <form
            onSubmit={(e) => e.preventDefault()}
            className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between"
          >
            {/* View / Album Switcher */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={!isDetailMode}
                onClick={backToAlbums}
                className={`inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                  !isDetailMode
                    ? 'border-[#0C6460] bg-[#0C6460] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-[#0C6460] hover:text-[#0C6460]'
                }`}
              >
                <FolderOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Albums ({formatNumber(albums.length)})</span>
              </button>

              <button
                type="button"
                aria-pressed={isDetailMode && !activeAlbum}
                onClick={openAllPhotos}
                className={`inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                  isDetailMode && !activeAlbum
                    ? 'border-[#0C6460] bg-[#0C6460] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-[#0C6460] hover:text-[#0C6460]'
                }`}
              >
                <Images className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>All Photographs ({formatNumber(media.length)})</span>
              </button>

              {albums.map((alb) => {
                const isSelected = activeAlbum?.slug === alb.slug;
                return (
                  <button
                    key={alb.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => openAlbum(alb.slug)}
                    className={`hidden min-h-11 touch-manipulation items-center rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:inline-flex ${
                      isSelected
                        ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0C6460]/40 hover:bg-white'
                    }`}
                  >
                    <span className="max-w-[14rem] truncate">{alb.title}</span>
                  </button>
                );
              })}
            </div>

            {/* Compact Album Selector on Mobile */}
            {albums.length > 0 ? (
              <div className="sm:hidden">
                <label htmlFor={albumSelectId} className="visually-hidden">
                  Select gallery album
                </label>
                <select
                  id={albumSelectId}
                  name="album"
                  value={activeAlbum?.slug || ''}
                  onChange={(e) => {
                    const nextSlug = e.target.value;
                    if (nextSlug) openAlbum(nextSlug);
                    else openAllPhotos();
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                >
                  <option value="">All Published Albums ({formatNumber(albums.length)})</option>
                  {albums.map((alb) => (
                    <option key={alb.id} value={alb.slug}>
                      {alb.title}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {/* Search Input */}
            <div className="relative w-full shrink-0 lg:w-72">
              <label htmlFor={searchInputId} className="visually-hidden">
                Search photographs by speaker, venue, caption, or tag
              </label>
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                id={searchInputId}
                name="gallery_query"
                type="search"
                autoComplete="off"
                enterKeyHint="search"
                value={query}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  updateParams({
                    q: nextVal || null,
                    view: nextVal && !activeAlbum ? 'all' : viewMode || null,
                  });
                }}
                placeholder="Search speakers, venue, training…"
                className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-500"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => updateParams({ q: null })}
                  aria-label="Clear photograph search"
                  className="absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 touch-manipulation items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </form>

          {/* Tag Filter Strip (visible in album detail or all-photos view) */}
          {isDetailMode && availableTags.length > 0 ? (
            <div className="mt-4 border-t border-slate-200 pt-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                  <TagIcon className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  Filter by topic:
                </span>
                <button
                  type="button"
                  aria-pressed={!selectedTag}
                  onClick={() => updateParams({ tag: null })}
                  className={`inline-flex min-h-11 touch-manipulation items-center rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    !selectedTag
                      ? 'border-[#0C6460] bg-[#0C6460] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0C6460]/50'
                  }`}
                >
                  All Topics
                </button>
                {visibleTags.map((entry) => {
                  const active = selectedTag === entry.tag;
                  return (
                    <button
                      key={entry.tag}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateParams({ tag: active ? null : entry.tag })}
                      className={`inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#0C6460] bg-[#0C6460] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-[#0C6460]/50 hover:text-[#0C6460]'
                      }`}
                    >
                      <span>{entry.label}</span>
                      <span
                        className={`tabular-nums ${active ? 'text-emerald-100' : 'text-slate-600'}`}
                      >
                        {formatNumber(entry.count)}
                      </span>
                    </button>
                  );
                })}
                {availableTags.length > DEFAULT_TOPIC_LIMIT ? (
                  <button
                    type="button"
                    aria-expanded={showAllTopics}
                    onClick={() => setShowAllTopics((prev) => !prev)}
                    className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-full border border-dashed border-[#0C6460]/45 bg-[#EFFDFC]/60 px-3.5 py-2 text-xs font-semibold text-[#024526] transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC]"
                  >
                    <span>
                      {showAllTopics
                        ? 'Show Fewer Topics'
                        : `Show All Topics (${formatNumber(availableTags.length)})`}
                    </span>
                    {showAllTopics ? (
                      <ChevronUp className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
        </search>

        {/* Centralized Live Announcer */}
        <p className="visually-hidden" role="status" aria-live="polite">
          {loading && media.length === 0
            ? 'Loading gallery archive…'
            : isDetailMode
              ? `Showing ${filteredPhotos.length} ${filteredPhotos.length === 1 ? 'photograph' : 'photographs'}`
              : `Showing ${albums.length} ${albums.length === 1 ? 'album' : 'albums'}`}
        </p>

        {/* Main Content: Loading -> Album Index -> Album Detail / Photo Grid */}
        <div className="mt-8">
          {loading && media.length === 0 && albums.length === 0 ? (
            <CardSkeleton count={6} />
          ) : !isDetailMode ? (
            <div>
              <SectionHeader
                eyebrow="Published Collections"
                title="Browse Photography by Album"
                lede="Select an album to review documented sessions, speaker remarks, venue scenes, and TSL Academy workshops."
                className="mb-6"
              />

              {albums.length === 0 ? (
                <EmptyState
                  icon={<Images className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
                  title="No Published Gallery Albums Yet"
                  description="Published photography collections from TSL Sustainability summits and TSL Academy workshops will appear here once added in the CMS."
                  actionLabel="Explore Upcoming Events"
                  actionTo="/events"
                />
              ) : (
                <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {albums.map((album) => (
                    <GalleryAlbumMosaicCard
                      key={album.id}
                      album={album}
                      photos={mediaByAlbum.get(album.id) ?? []}
                      onSelect={openAlbum}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div>
              {/* Album Context Header */}
              {activeAlbum ? (
                <div className="mb-6 flex flex-col justify-between gap-4 rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/75 p-5 sm:flex-row sm:items-center sm:p-6">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {activeAlbum.category ? (
                        <Badge label={activeAlbum.category} tone="teal" />
                      ) : null}
                      <span className="text-xs font-semibold text-[#024526] tabular-nums">
                        {formatNumber(filteredPhotos.length)} of {formatNumber(scopedPhotos.length)}{' '}
                        {scopedPhotos.length === 1 ? 'photograph' : 'photographs'}
                      </span>
                    </div>
                    <h2 className="mt-2 text-xl font-bold text-[#024526]">{activeAlbum.title}</h2>
                    {activeAlbum.description ? (
                      <p className="mt-1 text-sm leading-relaxed text-slate-700">
                        {activeAlbum.description}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-4 text-xs font-medium text-slate-700">
                    {activeAlbum.event_date ? (
                      <span className="inline-flex items-center gap-1.5 tabular-nums">
                        <Calendar
                          className="h-4 w-4 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {formatDate(activeAlbum.event_date)}
                      </span>
                    ) : null}
                    {activeAlbum.location ? (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin
                          className="h-4 w-4 text-[#0C6460]"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {activeAlbum.location}
                      </span>
                    ) : null}
                  </div>
                </div>
              ) : (
                <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">All Archived Photographs</h2>
                    <p className="mt-1 text-xs font-semibold text-slate-600 tabular-nums">
                      Showing {formatNumber(filteredPhotos.length)} of {formatNumber(media.length)}{' '}
                      published photographs
                    </p>
                  </div>
                  {query || selectedTag ? (
                    <Button
                      variant="secondary"
                      size="md"
                      onClick={() => updateParams({ q: null, tag: null })}
                    >
                      Clear Filters
                    </Button>
                  ) : null}
                </div>
              )}

              {filteredPhotos.length === 0 ? (
                <EmptyState
                  icon={<Images className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
                  title="No Photographs Matched Your Filter"
                  description="Clear the active search term or topic filter, or return to the album directory to browse all collections."
                  actionLabel="Reset Filters"
                  onAction={() => updateParams({ q: null, tag: null })}
                  secondaryAction={
                    <Button variant="secondary" onClick={backToAlbums}>
                      Back to Albums
                    </Button>
                  }
                />
              ) : (
                /* Editorial Masonry Grid */
                <div className="columns-1 gap-5 space-y-5 sm:columns-2 lg:columns-3">
                  {filteredPhotos.map((photo, idx) => {
                    const frame = getMasonryAspect(photo, idx);
                    const albumLabel = !activeAlbum ? albumTitleById.get(photo.album_id) : null;
                    return (
                      <figure
                        key={photo.id}
                        style={{
                          contentVisibility: 'auto',
                          containIntrinsicSize: 'auto 380px',
                        }}
                        className="group break-inside-avoid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-xs)] transition-colors hover:border-[#0C6460]/45"
                      >
                        <button
                          ref={(el) => {
                            if (el) photoButtonRefs.current.set(photo.id, el);
                            else photoButtonRefs.current.delete(photo.id);
                          }}
                          type="button"
                          onClick={() => handleOpenLightbox(photo.id)}
                          aria-label={`Open photograph ${idx + 1} of ${filteredPhotos.length}: ${
                            photo.title || photo.alt_text || 'TSL Sustainability archive image'
                          }`}
                          className="block w-full touch-manipulation overflow-hidden bg-slate-100 text-left"
                        >
                          <div className={`relative w-full overflow-hidden ${frame.aspectClass}`}>
                            <img
                              src={photo.image_url}
                              alt={
                                photo.alt_text ||
                                photo.title ||
                                'TSL Sustainability event photograph'
                              }
                              width={frame.width}
                              height={frame.height}
                              loading="lazy"
                              decoding="async"
                              draggable={false}
                              onContextMenu={(e) => e.preventDefault()}
                              className={`h-full w-full transition-transform duration-300 motion-safe:group-hover:scale-[1.03] ${
                                frame.poster
                                  ? 'bg-slate-100 object-contain p-3'
                                  : 'object-cover object-top'
                              }`}
                            />
                          </div>
                        </button>

                        <figcaption className="p-4">
                          {albumLabel ? (
                            <p className="mb-1 text-[11px] font-semibold tracking-wider text-[#0C6460] uppercase">
                              {albumLabel}
                            </p>
                          ) : null}
                          <p className="text-sm font-bold text-slate-900">
                            {photo.title || 'TSL Sustainability Convening'}
                          </p>
                          {photo.caption ? (
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                              {photo.caption}
                            </p>
                          ) : null}
                          {photo.tags && photo.tags.length > 0 ? (
                            <ul role="list" className="mt-3 flex flex-wrap gap-1.5">
                              {photo.tags.slice(0, 3).map((tag) => (
                                <li key={tag}>
                                  <Badge label={formatTagLabel(tag)} tone="slate" />
                                </li>
                              ))}
                            </ul>
                          ) : null}
                        </figcaption>
                      </figure>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </Section>

      {/* Institutional CTA Band */}
      <Section tone="tint" padding="sm" border="top" container="default">
        <CtaBand
          eyebrow="Media & Event Enquiries"
          title="Press Accreditation and Institutional Convenings"
          lede="For media enquiries regarding TSL Sustainability summits, roundtables, or TSL Academy workshops, contact our Accra office."
          tone="forest"
          primaryAction={
            <ButtonLink to="/contact" variant="inverse">
              Contact Communications Desk
            </ButtonLink>
          }
          secondaryAction={
            <ButtonLink
              to="/events"
              variant="ghost"
              className="border border-white/25 text-white hover:bg-white/10 hover:text-white"
            >
              View Upcoming Events
            </ButtonLink>
          }
        />
      </Section>

      {/* Accessible Native <dialog> Lightbox */}
      <GalleryLightbox
        photos={filteredPhotos}
        activeIndex={lightboxIndex}
        albumTitle={activePhotoAlbumTitle}
        onIndexChange={handleLightboxIndexChange}
        onClose={handleLightboxClose}
      />
    </>
  );
}
