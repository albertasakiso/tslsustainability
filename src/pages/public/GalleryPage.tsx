import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronUp,
  FolderOpen,
  Images,
  MapPin,
  Tag as TagIcon,
} from 'lucide-react';
import {
  Badge,
  Button,
  ButtonLink,
  CardSkeleton,
  CtaBand,
  EmptyState,
  ListControlsBar,
  PageHero,
  Pagination,
  Section,
  SectionHeader,
  type ListActiveChip,
  type ListFilterConfig,
} from '../../components/ui';
import { GalleryAlbumMosaicCard } from '../../components/sections/engage/GalleryAlbumMosaicCard';
import { GalleryLightbox } from '../../components/sections/engage/GalleryLightbox';
import { formatTagLabel, isPosterMedia } from '../../components/sections/engage/engageUtils';
import { useCms, type GalleryMediaRow } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import { formatDate, formatNumber } from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

const ALBUM_PAGE_SIZE_OPTIONS = [6, 12, 24] as const;
const DEFAULT_ALBUM_PAGE_SIZE = 6;
const PHOTO_PAGE_SIZE_OPTIONS = [12, 24, 48] as const;
const DEFAULT_PHOTO_PAGE_SIZE = 12;

type AlbumSortKey = 'newest' | 'oldest' | 'title_asc' | 'most_photos';
type PhotoSortKey = 'featured' | 'title_asc' | 'newest';

const ALBUM_SORT_OPTIONS: { value: AlbumSortKey; label: string }[] = [
  { value: 'newest', label: 'Newest Event' },
  { value: 'oldest', label: 'Oldest Event' },
  { value: 'title_asc', label: 'Title A–Z' },
  { value: 'most_photos', label: 'Most Photographs' },
];

const PHOTO_SORT_OPTIONS: { value: PhotoSortKey; label: string }[] = [
  { value: 'featured', label: 'Featured Order' },
  { value: 'title_asc', label: 'Title A–Z' },
  { value: 'newest', label: 'Newest Added' },
];

function parseAlbumSort(raw: string | null): AlbumSortKey {
  if (raw === 'oldest' || raw === 'title_asc' || raw === 'most_photos') return raw;
  return 'newest';
}

function parsePhotoSort(raw: string | null): PhotoSortKey {
  if (raw === 'title_asc' || raw === 'newest') return raw;
  return 'featured';
}

function parseAllowedPageSize(
  raw: string | null,
  allowed: readonly number[],
  fallback: number
): number {
  const n = Number(raw);
  return allowed.includes(n) ? n : fallback;
}

function parsePositivePage(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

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
  if (index % 5 === 1) {
    return { aspectClass: 'aspect-[3/2]', width: 720, height: 480, poster: false };
  }
  if (index % 5 === 3) {
    return { aspectClass: 'aspect-[4/4]', width: 640, height: 640, poster: false };
  }
  return { aspectClass: 'aspect-[4/3]', width: 640, height: 480, poster: false };
}

export function GalleryPage() {
  const { albums, media, loading, getSection } = useCms();
  const { slug: routeAlbumSlug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const heroSection = getSection('gallery', 'hero');
  const [showAllTopics, setShowAllTopics] = useState(false);
  const photoButtonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const archiveTopRef = useRef<HTMLDivElement>(null);

  const albumSlug = searchParams.get('album') || routeAlbumSlug || '';
  const viewMode = searchParams.get('view') || '';
  const selectedCategory = searchParams.get('category') || 'all';
  const selectedTag = searchParams.get('tag') || '';
  const query = searchParams.get('q') || '';
  const openPhotoId = searchParams.get('photo') || '';
  const rawPage = parsePositivePage(searchParams.get('page'));

  const activeAlbum = useMemo(
    () => (albumSlug ? albums.find((a) => a.slug === albumSlug) ?? null : null),
    [albums, albumSlug]
  );

  // Photo view activates on ?album=<slug>, ?view=all, or ?tag=...; otherwise Album Index view stays active
  const isPhotoMode = Boolean(activeAlbum || viewMode === 'all' || selectedTag);

  const albumSort = parseAlbumSort(searchParams.get('sort'));
  const photoSort = parsePhotoSort(searchParams.get('sort'));
  const albumPageSize = parseAllowedPageSize(
    searchParams.get('per_page'),
    ALBUM_PAGE_SIZE_OPTIONS,
    DEFAULT_ALBUM_PAGE_SIZE
  );
  const photoPageSize = parseAllowedPageSize(
    searchParams.get('per_page'),
    PHOTO_PAGE_SIZE_OPTIONS,
    DEFAULT_PHOTO_PAGE_SIZE
  );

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

  // --- Album Index Filtering, Sorting & Pagination ---
  const albumCategories = useMemo(() => {
    const set = new Set<string>();
    for (const alb of albums) {
      if (alb.category?.trim()) set.add(alb.category.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [albums]);

  const filteredAlbums = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return albums.filter((alb) => {
      if (selectedCategory !== 'all' && (alb.category?.trim() || '') !== selectedCategory) {
        return false;
      }
      if (!needle) return true;
      return `${alb.title} ${alb.description ?? ''} ${alb.location ?? ''} ${alb.category ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [albums, selectedCategory, query]);

  const sortedAlbums = useMemo(() => {
    const list = [...filteredAlbums];
    list.sort((a, b) => {
      if (albumSort === 'title_asc') {
        return a.title.localeCompare(b.title);
      }
      if (albumSort === 'most_photos') {
        const countDiff = (mediaByAlbum.get(b.id)?.length ?? 0) - (mediaByAlbum.get(a.id)?.length ?? 0);
        if (countDiff !== 0) return countDiff;
        return a.title.localeCompare(b.title);
      }
      const aDate = a.event_date ? Date.parse(a.event_date) : Date.parse(a.created_at || '1970-01-01');
      const bDate = b.event_date ? Date.parse(b.event_date) : Date.parse(b.created_at || '1970-01-01');
      const aTime = Number.isNaN(aDate) ? 0 : aDate;
      const bTime = Number.isNaN(bDate) ? 0 : bDate;
      if (albumSort === 'oldest') {
        if (aTime !== bTime) return aTime - bTime;
        return a.title.localeCompare(b.title);
      }
      if (aTime !== bTime) return bTime - aTime;
      return a.sort_order - b.sort_order;
    });
    return list;
  }, [filteredAlbums, albumSort, mediaByAlbum]);

  const albumTotalPages = Math.max(1, Math.ceil(sortedAlbums.length / albumPageSize));
  const safeAlbumPage = Math.min(rawPage, albumTotalPages);
  const paginatedAlbums = useMemo(() => {
    const start = (safeAlbumPage - 1) * albumPageSize;
    return sortedAlbums.slice(start, start + albumPageSize);
  }, [sortedAlbums, safeAlbumPage, albumPageSize]);

  // --- Photo View Filtering, Sorting & Pagination ---
  const scopedPhotos = useMemo(() => {
    if (activeAlbum) {
      return media.filter((item) => item.album_id === activeAlbum.id);
    }
    return media;
  }, [media, activeAlbum]);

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

  const sortedPhotos = useMemo(() => {
    const list = [...filteredPhotos];
    list.sort((a, b) => {
      if (photoSort === 'title_asc') {
        const aLabel = a.title || a.alt_text || 'TSL Sustainability Convening';
        const bLabel = b.title || b.alt_text || 'TSL Sustainability Convening';
        return aLabel.localeCompare(bLabel);
      }
      if (photoSort === 'newest') {
        const aTime = a.created_at ? Date.parse(a.created_at) : 0;
        const bTime = b.created_at ? Date.parse(b.created_at) : 0;
        if (aTime !== bTime) return bTime - aTime;
        return a.sort_order - b.sort_order;
      }
      // featured: featured first, then sort_order
      if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return (a.title || '').localeCompare(b.title || '');
    });
    return list;
  }, [filteredPhotos, photoSort]);

  const photoTotalPages = Math.max(1, Math.ceil(sortedPhotos.length / photoPageSize));
  const safePhotoPage = Math.min(rawPage, photoTotalPages);
  const photoSliceOffset = (safePhotoPage - 1) * photoPageSize;

  const paginatedPhotos = useMemo(
    () => sortedPhotos.slice(photoSliceOffset, photoSliceOffset + photoPageSize),
    [sortedPhotos, photoSliceOffset, photoPageSize]
  );

  // Lightbox indexes directly into the full filtered & sorted array so arrow nav crosses page boundaries cleanly
  const lightboxIndex = useMemo(() => {
    if (!openPhotoId) return null;
    const idx = sortedPhotos.findIndex((p) => p.id === openPhotoId);
    return idx >= 0 ? idx : null;
  }, [openPhotoId, sortedPhotos]);

  const updateParams = useCallback(
    (patch: Record<string, string | null>, replace = true) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, val] of Object.entries(patch)) {
        if (!val || (key !== 'q' && val === 'all')) next.delete(key);
        else next.set(key, val);
      }
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams]
  );

  const scrollToArchiveTop = useCallback(() => {
    const el = archiveTopRef.current;
    if (!el) return;
    el.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  // Clear invalid tag when switching albums
  useEffect(() => {
    if (selectedTag && availableTags.length > 0 && !availableTags.some((t) => t.tag === selectedTag)) {
      updateParams({ tag: null, page: null }, true);
    }
  }, [selectedTag, availableTags, updateParams]);

  const openAlbum = useCallback(
    (slug: string) => {
      if (routeAlbumSlug) {
        navigate(`/gallery?album=${encodeURIComponent(slug)}`, { replace: false });
        return;
      }
      const next = new URLSearchParams();
      next.set('album', slug);
      setSearchParams(next, { replace: false });
    },
    [navigate, routeAlbumSlug, setSearchParams]
  );

  const openAllPhotos = useCallback(() => {
    if (routeAlbumSlug) {
      navigate('/gallery?view=all', { replace: false });
      return;
    }
    const next = new URLSearchParams();
    next.set('view', 'all');
    setSearchParams(next, { replace: false });
  }, [navigate, routeAlbumSlug, setSearchParams]);

  const backToAlbums = useCallback(() => {
    if (routeAlbumSlug) {
      navigate('/gallery', { replace: false });
      return;
    }
    setSearchParams({}, { replace: false });
  }, [navigate, routeAlbumSlug, setSearchParams]);

  const handleOpenLightbox = useCallback(
    (photoId: string) => {
      updateParams({ photo: photoId }, false);
    },
    [updateParams]
  );

  const handleLightboxIndexChange = useCallback(
    (nextIdx: number) => {
      const nextPhoto = sortedPhotos[nextIdx];
      if (!nextPhoto) return;
      updateParams({ photo: nextPhoto.id }, true);
    },
    [sortedPhotos, updateParams]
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

  // Active chips & clear handlers per mode
  const clearAlbumFilters = useCallback(() => {
    updateParams({ q: null, category: null, sort: null, page: null }, true);
  }, [updateParams]);

  const clearPhotoFilters = useCallback(() => {
    const next = new URLSearchParams();
    if (activeAlbum) next.set('album', activeAlbum.slug);
    else next.set('view', 'all');
    setSearchParams(next, { replace: true });
  }, [activeAlbum, setSearchParams]);

  const albumActiveChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (query.trim()) {
      chips.push({
        key: 'q',
        label: `Search: “${query.trim()}”`,
        onRemove: () => updateParams({ q: null, page: null }),
      });
    }
    if (selectedCategory !== 'all') {
      chips.push({
        key: 'category',
        label: `Category: ${selectedCategory}`,
        onRemove: () => updateParams({ category: null, page: null }),
      });
    }
    if (albumSort !== 'newest') {
      const label = ALBUM_SORT_OPTIONS.find((o) => o.value === albumSort)?.label ?? albumSort;
      chips.push({
        key: 'sort',
        label: `Sorted: ${label}`,
        onRemove: () => updateParams({ sort: null, page: null }),
      });
    }
    return chips;
  }, [query, selectedCategory, albumSort, updateParams]);

  const photoActiveChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (query.trim()) {
      chips.push({
        key: 'q',
        label: `Search: “${query.trim()}”`,
        onRemove: () => updateParams({ q: null, page: null }),
      });
    }
    if (activeAlbum) {
      chips.push({
        key: 'album',
        label: `Album: ${activeAlbum.title}`,
        onRemove: openAllPhotos,
      });
    }
    if (selectedTag) {
      chips.push({
        key: 'tag',
        label: `Topic: ${formatTagLabel(selectedTag)}`,
        onRemove: () => updateParams({ tag: null, page: null }),
      });
    }
    if (photoSort !== 'featured') {
      const label = PHOTO_SORT_OPTIONS.find((o) => o.value === photoSort)?.label ?? photoSort;
      chips.push({
        key: 'sort',
        label: `Sorted: ${label}`,
        onRemove: () => updateParams({ sort: null, page: null }),
      });
    }
    return chips;
  }, [query, activeAlbum, selectedTag, photoSort, updateParams, openAllPhotos]);

  const photoFilters = useMemo<ListFilterConfig[]>(() => {
    const filters: ListFilterConfig[] = [];
    if (albums.length > 0) {
      filters.push({
        key: 'album',
        label: 'Album',
        value: activeAlbum?.slug || 'all',
        onChange: (val) => {
          const next = new URLSearchParams(searchParams);
          next.delete('page');
          if (val === 'all') {
            next.delete('album');
            next.set('view', 'all');
          } else {
            next.set('album', val);
            next.delete('view');
          }
          if (routeAlbumSlug) {
            navigate(`/gallery?${next.toString()}`, { replace: true });
          } else {
            setSearchParams(next, { replace: true });
          }
        },
        options: [
          { value: 'all', label: `All Albums (${formatNumber(media.length)} photos)` },
          ...albums.map((alb) => ({
            value: alb.slug,
            label: `${alb.title} (${formatNumber(mediaByAlbum.get(alb.id)?.length ?? 0)})`,
          })),
        ],
      });
    }
    if (availableTags.length > 0) {
      filters.push({
        key: 'tag',
        label: 'Topic Tag',
        value: selectedTag || 'all',
        onChange: (val) => updateParams({ tag: val === 'all' ? null : val, page: null }),
        options: [
          { value: 'all', label: 'All Topics' },
          ...availableTags.map((t) => ({
            value: t.tag,
            label: `${t.label} (${formatNumber(t.count)})`,
          })),
        ],
      });
    }
    return filters;
  }, [albums, activeAlbum, media.length, mediaByAlbum, availableTags, selectedTag, searchParams, setSearchParams, updateParams, routeAlbumSlug, navigate]);

  const heroTitle = activeAlbum
    ? activeAlbum.title
    : heroSection?.title || 'Summit, Roundtable & TSL Academy Gallery';

  const heroLede = activeAlbum
    ? activeAlbum.description ||
      'Selected photography documented at TSL Sustainability convenings and executive programmes in Accra.'
    : heroSection?.subtitle ||
      'Browse official photography archives from the 1st Africa Global ESG & Sustainability Reporting Summit at Mövenpick Ambassador Hotel, executive roundtables, and TSL Academy workshops in Accra.';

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
    jsonLd: [
      buildWebPageJsonLd({
        type: 'CollectionPage',
        name: activeAlbum ? `${activeAlbum.title} — Photo Gallery` : 'Event & Summit Photo Gallery',
        description: heroLede,
        path: activeAlbum ? `/gallery/${activeAlbum.slug}` : '/gallery',
      }),
      buildBreadcrumbJsonLd(
        activeAlbum
          ? [
              { name: 'Home', path: '/' },
              { name: 'Gallery', path: '/gallery' },
              { name: activeAlbum.title, path: `/gallery/${activeAlbum.slug}` },
            ]
          : [
              { name: 'Home', path: '/' },
              { name: 'Gallery', path: '/gallery' },
            ]
      ),
    ],
  });

  const activePhotoAlbumTitle =
    lightboxIndex !== null && sortedPhotos[lightboxIndex]
      ? albumTitleById.get(sortedPhotos[lightboxIndex].album_id) ?? null
      : null;

  const albumStart = sortedAlbums.length === 0 ? 0 : (safeAlbumPage - 1) * albumPageSize + 1;
  const albumEnd = Math.min(safeAlbumPage * albumPageSize, sortedAlbums.length);
  const albumSummaryText =
    sortedAlbums.length === 0
      ? `No albums matched out of ${formatNumber(albums.length)} published collections`
      : `Showing ${formatNumber(albumStart)}–${formatNumber(albumEnd)} of ${formatNumber(sortedAlbums.length)} published ${sortedAlbums.length === 1 ? 'album' : 'albums'}`;

  const photoStart = sortedPhotos.length === 0 ? 0 : photoSliceOffset + 1;
  const photoEnd = Math.min(photoSliceOffset + photoPageSize, sortedPhotos.length);
  const photoSummaryText =
    sortedPhotos.length === 0
      ? `No photographs matched out of ${formatNumber(scopedPhotos.length)} archived images`
      : `Showing ${formatNumber(photoStart)}–${formatNumber(photoEnd)} of ${formatNumber(sortedPhotos.length)} ${sortedPhotos.length === 1 ? 'photograph' : 'photographs'}`;

  return (
    <>
      <PageHero
        eyebrow={activeAlbum ? 'Media Archives' : heroSection?.eyebrow || 'Media Archives'}
        title={heroTitle}
        lede={heroLede}
        breadcrumbs={breadcrumbs}
        mediaUrl={
          activeAlbum?.cover_image_url ||
          heroSection?.media_url ||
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
            : heroSection?.media_alt ||
              'Delegates gathered at the 1st Africa Global ESG and Sustainability Reporting Summit in Accra'
        }
        actions={
          !isPhotoMode && media.length > 0 ? (
            <Button
              variant="inverse"
              onClick={openAllPhotos}
              iconLeft={<Images className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Browse All Photographs ({formatNumber(media.length)})
            </Button>
          ) : isPhotoMode ? (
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
        <div ref={archiveTopRef} className="scroll-mt-24 space-y-4">
          {/* Primary View & Album Mode Switcher */}
          <div
            role="group"
            aria-label="Gallery archive views"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={!isPhotoMode}
              onClick={backToAlbums}
              className={`inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                !isPhotoMode
                  ? 'border-[#0C6460] bg-[#0C6460] text-white'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-[#0C6460] hover:text-[#0C6460]'
              }`}
            >
              <FolderOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>Albums ({formatNumber(albums.length)})</span>
            </button>

            <button
              type="button"
              aria-pressed={isPhotoMode && !activeAlbum}
              onClick={openAllPhotos}
              className={`inline-flex min-h-11 touch-manipulation items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                isPhotoMode && !activeAlbum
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
                  className={`hidden min-h-11 touch-manipulation items-center rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors md:inline-flex ${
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

          {/* Mode-Aware Shared ListControlsBar */}
          {!isPhotoMode ? (
            <ListControlsBar
              ariaLabel="Search, filter, and sort photo albums"
              searchValue={query}
              onSearchChange={(val) => updateParams({ q: val || null, page: null })}
              searchPlaceholder="Search albums by event, location, or theme…"
              searchLabel="Search gallery albums"
              filters={
                albumCategories.length > 0
                  ? [
                      {
                        key: 'category',
                        label: 'Category',
                        value: selectedCategory,
                        onChange: (val) =>
                          updateParams({ category: val === 'all' ? null : val, page: null }),
                        options: [
                          { value: 'all', label: `All Categories (${formatNumber(albums.length)})` },
                          ...albumCategories.map((cat) => ({ value: cat, label: cat })),
                        ],
                      },
                    ]
                  : []
              }
              sortValue={albumSort}
              sortLabel="Sort albums"
              sortOptions={ALBUM_SORT_OPTIONS}
              onSortChange={(val) =>
                updateParams({ sort: val === 'newest' ? null : val, page: null })
              }
              activeChips={albumActiveChips}
              onClearAll={albumActiveChips.length > 0 ? clearAlbumFilters : undefined}
              summaryText={albumSummaryText}
            />
          ) : (
            <div className="space-y-3">
              <ListControlsBar
                ariaLabel="Search, filter, and sort gallery photographs"
                searchValue={query}
                onSearchChange={(val) => updateParams({ q: val || null, page: null })}
                searchPlaceholder="Search speakers, venue, training, caption, or tag…"
                searchLabel="Search gallery photographs"
                filters={photoFilters}
                sortValue={photoSort}
                sortLabel="Sort photographs"
                sortOptions={PHOTO_SORT_OPTIONS}
                onSortChange={(val) =>
                  updateParams({ sort: val === 'featured' ? null : val, page: null })
                }
                activeChips={photoActiveChips}
                onClearAll={
                  query.trim() || selectedTag || photoSort !== 'featured'
                    ? clearPhotoFilters
                    : undefined
                }
                summaryText={photoSummaryText}
              />

              {/* Compact Topic Quick-Filter Strip (Top 6 + Show All Topics Toggle) */}
              {availableTags.length > 0 ? (
                <div
                  role="group"
                  aria-label="Filter photographs by topic tag"
                  className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600">
                    <TagIcon className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    Topics:
                  </span>
                  <button
                    type="button"
                    aria-pressed={!selectedTag}
                    onClick={() => updateParams({ tag: null, page: null })}
                    className={`inline-flex min-h-11 touch-manipulation items-center rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                      !selectedTag
                        ? 'border-[#0C6460] bg-[#0C6460] text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-[#0C6460]/50'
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
                        onClick={() =>
                          updateParams({ tag: active ? null : entry.tag, page: null })
                        }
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
              ) : null}
            </div>
          )}
        </div>

        {/* Main Content: Loading -> Album Index -> Album Detail / Photo Grid */}
        <div className="mt-8">
          {loading && media.length === 0 && albums.length === 0 ? (
            <CardSkeleton count={6} />
          ) : !isPhotoMode ? (
            <div>
              <SectionHeader
                eyebrow="Published Collections"
                title="Browse Photography by Album"
                lede="Select an album to review documented sessions, speaker remarks, venue scenes, and TSL Academy workshops."
                className="mb-6"
              />

              {sortedAlbums.length === 0 ? (
                <EmptyState
                  icon={<Images className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
                  title={
                    albums.length === 0
                      ? 'No Published Gallery Albums Yet'
                      : 'No Albums Matched Your Filter'
                  }
                  description={
                    albums.length === 0
                      ? 'Published photography collections from TSL Sustainability summits and TSL Academy workshops will appear here once added in the CMS.'
                      : 'Clear your active search keyword or category filter to view all published photo albums.'
                  }
                  actionLabel={albums.length === 0 ? 'Explore Upcoming Events' : 'Reset Filters'}
                  actionTo={albums.length === 0 ? '/events' : undefined}
                  onAction={albums.length === 0 ? undefined : clearAlbumFilters}
                />
              ) : (
                <>
                  <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {paginatedAlbums.map((album) => (
                      <GalleryAlbumMosaicCard
                        key={album.id}
                        album={album}
                        photos={mediaByAlbum.get(album.id) ?? []}
                        onSelect={openAlbum}
                      />
                    ))}
                  </div>

                  <Pagination
                    page={safeAlbumPage}
                    totalPages={albumTotalPages}
                    totalItems={sortedAlbums.length}
                    pageSize={albumPageSize}
                    pageSizeOptions={[...ALBUM_PAGE_SIZE_OPTIONS]}
                    onPageChange={(nextPage) => {
                      updateParams({ page: nextPage <= 1 ? null : String(nextPage) }, false);
                      scrollToArchiveTop();
                    }}
                    onPageSizeChange={(nextSize) =>
                      updateParams(
                        {
                          per_page: nextSize === DEFAULT_ALBUM_PAGE_SIZE ? null : String(nextSize),
                          page: null,
                        },
                        true
                      )
                    }
                    itemLabel="albums"
                    alwaysShowSummary
                    className="mt-8"
                  />
                </>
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
                        {formatNumber(sortedPhotos.length)} of {formatNumber(scopedPhotos.length)}{' '}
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
                      {photoSummaryText} across {formatNumber(albums.length)} published{' '}
                      {albums.length === 1 ? 'album' : 'albums'}
                    </p>
                  </div>
                </div>
              )}

              {sortedPhotos.length === 0 ? (
                <EmptyState
                  icon={<Images className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
                  title="No Photographs Matched Your Filter"
                  description="Clear the active search term or topic filter, or return to the album directory to browse all collections."
                  actionLabel="Reset Filters"
                  onAction={clearPhotoFilters}
                  secondaryAction={
                    <Button variant="secondary" onClick={backToAlbums}>
                      Back to Albums
                    </Button>
                  }
                />
              ) : (
                <>
                  {/* Editorial Masonry Grid (current page slice) */}
                  <div className="columns-1 gap-5 space-y-5 sm:columns-2 lg:columns-3">
                    {paginatedPhotos.map((photo, localIdx) => {
                      const globalIdx = photoSliceOffset + localIdx;
                      const frame = getMasonryAspect(photo, globalIdx);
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
                            aria-label={`Open photograph ${globalIdx + 1} of ${sortedPhotos.length}: ${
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

                  <Pagination
                    page={safePhotoPage}
                    totalPages={photoTotalPages}
                    totalItems={sortedPhotos.length}
                    pageSize={photoPageSize}
                    pageSizeOptions={[...PHOTO_PAGE_SIZE_OPTIONS]}
                    onPageChange={(nextPage) => {
                      updateParams({ page: nextPage <= 1 ? null : String(nextPage) }, false);
                      scrollToArchiveTop();
                    }}
                    onPageSizeChange={(nextSize) =>
                      updateParams(
                        {
                          per_page: nextSize === DEFAULT_PHOTO_PAGE_SIZE ? null : String(nextSize),
                          page: null,
                        },
                        true
                      )
                    }
                    itemLabel="photographs"
                    alwaysShowSummary
                    className="mt-8"
                  />
                </>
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

      {/* Accessible Native <dialog> Lightbox (full filtered & sorted list across pages) */}
      <GalleryLightbox
        photos={sortedPhotos}
        activeIndex={lightboxIndex}
        albumTitle={activePhotoAlbumTitle}
        onIndexChange={handleLightboxIndexChange}
        onClose={handleLightboxClose}
      />
    </>
  );
}
