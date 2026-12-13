import { useCallback, useEffect, useId, useRef } from 'react';
import { ChevronLeft, ChevronRight, Images, Shield, X } from 'lucide-react';
import type { GalleryMediaRow } from '../../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../../lib/dialog';
import { formatTagLabel } from './engageUtils';

interface GalleryLightboxProps {
  photos: GalleryMediaRow[];
  activeIndex: number | null;
  albumTitle?: string | null;
  onIndexChange: (nextIndex: number) => void;
  onClose: (lastViewedId?: string) => void;
}

export function GalleryLightbox({
  photos,
  activeIndex,
  albumTitle,
  onIndexChange,
  onClose,
}: GalleryLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const titleId = useId();
  const captionId = useId();

  const currentPhoto =
    activeIndex !== null && activeIndex >= 0 && activeIndex < photos.length
      ? photos[activeIndex]
      : null;

  const currentPhotoIdRef = useRef<string | undefined>(undefined);
  currentPhotoIdRef.current = currentPhoto?.id;

  const handleClose = useCallback(() => {
    onClose(currentPhotoIdRef.current);
  }, [onClose]);

  useModalDialog(dialogRef, Boolean(currentPhoto), handleClose, {
    lightDismiss: true,
  });

  const goPrev = useCallback(() => {
    if (activeIndex === null || photos.length <= 1) return;
    onIndexChange((activeIndex - 1 + photos.length) % photos.length);
  }, [activeIndex, photos.length, onIndexChange]);

  const goNext = useCallback(() => {
    if (activeIndex === null || photos.length <= 1) return;
    onIndexChange((activeIndex + 1) % photos.length);
  }, [activeIndex, photos.length, onIndexChange]);

  useEffect(() => {
    if (activeIndex === null || photos.length === 0) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        goNext();
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        goPrev();
      } else if (event.key === 'Home') {
        event.preventDefault();
        onIndexChange(0);
      } else if (event.key === 'End') {
        event.preventDefault();
        onIndexChange(photos.length - 1);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, photos.length, goNext, goPrev, onIndexChange]);

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (event.touches.length !== 1) return;
    const t = event.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    if (!touchStartRef.current || event.changedTouches.length !== 1) return;
    const t = event.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (Math.abs(dx) >= 48 && Math.abs(dy) < 72) {
      if (dx < 0) goNext();
      else goPrev();
    }
  }

  const counterText =
    activeIndex !== null && photos.length > 0
      ? `${activeIndex + 1} of ${photos.length}`
      : '';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={currentPhoto?.caption || currentPhoto?.alt_text ? captionId : undefined}
      className="w-full max-w-5xl bg-[#0F172A] p-0 text-white"
      {...getClosedByProps('any')}
    >
      {currentPhoto ? (
        <div className="flex max-h-[92dvh] flex-col">
          {/* Live region announces slide transitions to assistive technology */}
          <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
            {`Viewing photograph ${counterText}: ${currentPhoto.title || currentPhoto.alt_text || 'TSL Sustainability archive image'}`}
          </div>

          {/* Header Bar */}
          <div className="flex items-center justify-between gap-4 border-b border-white/15 bg-[#0A1210] px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Images
                className="h-5 w-5 shrink-0 text-emerald-300"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <h2 id={titleId} className="truncate text-sm font-bold text-white sm:text-base">
                  {currentPhoto.title || 'TSL Sustainability Archive Photograph'}
                </h2>
                {albumTitle ? (
                  <p className="truncate text-xs text-slate-300">{albumTitle}</p>
                ) : null}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-slate-100 tabular-nums">
                {counterText}
              </span>
              <button
                type="button"
                autoFocus
                onClick={handleClose}
                aria-label="Close photograph viewer"
                className="inline-flex h-11 w-11 touch-manipulation items-center justify-center rounded-xl text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
              >
                <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Stage — Swipeable & Download-Free Viewing */}
          <div
            className="relative flex min-h-[280px] flex-1 items-center justify-center overflow-hidden bg-black px-3 py-4 select-none sm:px-16 sm:py-6"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div className="relative flex max-h-[62dvh] max-w-full items-center justify-center">
              <img
                src={currentPhoto.image_url}
                alt={
                  currentPhoto.alt_text ||
                  currentPhoto.title ||
                  'TSL Sustainability archive photograph'
                }
                width={1280}
                height={854}
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onContextMenu={(e) => e.preventDefault()}
                className="max-h-[62dvh] w-auto max-w-full rounded-lg object-contain select-none"
              />
              {/* Protective non-interactive overlay discourages casual image save/drag */}
              <div
                aria-hidden="true"
                onContextMenu={(e) => e.preventDefault()}
                className="absolute inset-0 z-10 bg-transparent"
              />
            </div>

            {photos.length > 1 ? (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous photograph"
                  className="absolute top-1/2 left-2 z-20 inline-flex h-11 w-11 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border border-white/20 bg-[#0F172A]/85 text-white transition-colors hover:bg-[#0C6460] sm:left-4"
                >
                  <ChevronLeft className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next photograph"
                  className="absolute top-1/2 right-2 z-20 inline-flex h-11 w-11 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full border border-white/20 bg-[#0F172A]/85 text-white transition-colors hover:bg-[#0C6460] sm:right-4"
                >
                  <ChevronRight className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </>
            ) : null}
          </div>

          {/* Caption, Tags & Institutional Attribution Footer */}
          <div className="border-t border-white/15 bg-[#0A1210] px-4 py-4 sm:px-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0 flex-1">
                {currentPhoto.caption || currentPhoto.alt_text ? (
                  <p id={captionId} className="text-sm leading-relaxed text-slate-100">
                    {currentPhoto.caption || currentPhoto.alt_text}
                  </p>
                ) : null}

                {currentPhoto.tags && currentPhoto.tags.length > 0 ? (
                  <ul role="list" className="mt-2.5 flex flex-wrap gap-1.5">
                    {currentPhoto.tags.map((tag) => (
                      <li
                        key={tag}
                        className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-xs font-medium text-emerald-200"
                      >
                        {formatTagLabel(tag)}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>

              <div className="flex shrink-0 flex-col items-start gap-1 text-xs text-slate-300 sm:items-end">
                <span className="inline-flex items-center gap-1.5">
                  <Shield className="h-4 w-4 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                  View-only archive · <span translate="no">TSL Sustainability</span>
                </span>
                {photos.length > 1 ? (
                  <span className="text-slate-300">
                    Use Left and Right arrow keys or swipe to browse
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
