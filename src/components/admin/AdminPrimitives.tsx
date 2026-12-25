import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CornerDownLeft,
  Search,
  X,
} from 'lucide-react';

/* ============================================================================
   1. AdminPageHeader — Institutional page heading, breadcrumbs & action bar
   ============================================================================ */
export interface AdminBreadcrumbItem {
  label: string;
  to?: string;
}

export interface AdminPageHeaderProps {
  title: string;
  description?: string;
  eyebrow?: string;
  breadcrumbs?: AdminBreadcrumbItem[];
  badge?: ReactNode;
  actions?: ReactNode;
}

export function AdminPageHeader({
  title,
  description,
  eyebrow,
  breadcrumbs,
  badge,
  actions,
}: AdminPageHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-1">
      <div className="min-w-0 space-y-1.5">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1">
                  {idx > 0 && (
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  {crumb.to && !isLast ? (
                    <Link
                      to={crumb.to}
                      className="hover:text-[#0C6460] font-medium transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className={isLast ? 'font-semibold text-slate-700' : undefined}>
                      {crumb.label}
                    </span>
                  )}
                </span>
              );
            })}
          </nav>
        )}

        {(eyebrow || badge) && (
          <div className="flex flex-wrap items-center gap-2">
            {eyebrow && (
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0C6460]">
                {eyebrow}
              </span>
            )}
            {badge}
          </div>
        )}

        <h1 className="text-2xl font-bold text-slate-900 tracking-tight leading-tight">
          {title}
        </h1>
        {description && (
          <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">{description}</p>
        )}
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 min-w-0 max-w-full">{actions}</div>
      )}
    </div>
  );
}

/* ============================================================================
   2. AdminKpiCard & AdminKpiGrid — Restrained tabular metric cards
   ============================================================================ */
export type AdminTone = 'teal' | 'forest' | 'emerald' | 'amber' | 'rose' | 'slate' | 'sky';

export interface AdminKpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ReactNode;
  tone?: AdminTone;
  to?: string;
  loading?: boolean;
}

const KPI_ICON_TONES: Record<AdminTone, string> = {
  teal: 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/15',
  forest: 'bg-emerald-50 text-[#024526] border-emerald-200',
  emerald: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  amber: 'bg-amber-50 text-[#B45309] border-amber-200',
  rose: 'bg-red-50 text-red-700 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  sky: 'bg-sky-50 text-sky-800 border-sky-200',
};

export function AdminKpiCard({
  label,
  value,
  hint,
  icon,
  tone = 'teal',
  to,
  loading = false,
}: AdminKpiCardProps) {
  const inner = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 leading-snug">
          {label}
        </span>
        {icon && (
          <span
            className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border shrink-0 ${KPI_ICON_TONES[tone]}`}
          >
            {icon}
          </span>
        )}
      </div>
      <div className="mt-3">
        {loading ? (
          <div className="h-7 w-24 rounded bg-slate-100 animate-pulse" />
        ) : (
          <p className="text-2xl font-bold text-slate-900 tabular-nums tracking-tight">{value}</p>
        )}
        {hint && (
          <p className="mt-1 text-xs text-slate-600 tabular-nums truncate" title={hint}>
            {hint}
          </p>
        )}
      </div>
    </>
  );

  const baseClass =
    'bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between min-w-0';

  if (to) {
    return (
      <Link
        to={to}
        className={`${baseClass} hover:border-[#0C6460]/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]`}
      >
        {inner}
      </Link>
    );
  }

  return <div className={baseClass}>{inner}</div>;
}

export function AdminKpiGrid({
  children,
  columns = 4,
  ariaLabel = 'Key performance metrics',
}: {
  children: ReactNode;
  columns?: 2 | 3 | 4 | 5;
  ariaLabel?: string;
}) {
  const gridCols =
    columns === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
        : columns === 5
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <section aria-label={ariaLabel} className={`grid gap-4 ${gridCols}`}>
      {children}
    </section>
  );
}

/* ============================================================================
   3. AdminSectionCard — Consistent panel container with optional header/footer
   ============================================================================ */
export interface AdminSectionCardProps {
  title?: string;
  description?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  padding?: 'none' | 'sm' | 'md';
  className?: string;
  children: ReactNode;
}

export function AdminSectionCard({
  title,
  description,
  icon,
  actions,
  footer,
  padding = 'md',
  className = '',
  children,
}: AdminSectionCardProps) {
  const padCls = padding === 'none' ? '' : padding === 'sm' ? 'p-4' : 'p-5 sm:p-6';

  return (
    <section className={`min-w-0 bg-white border border-slate-200 rounded-xl shadow-xs overflow-x-clip ${className}`}>
      {(title || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200 bg-slate-50/60 rounded-t-xl">
          <div className="flex items-start gap-2.5 min-w-0">
            {icon && <span className="mt-0.5 text-[#0C6460] shrink-0">{icon}</span>}
            <div className="min-w-0">
              {title && (
                <h2 className="text-base font-semibold text-slate-900 leading-snug">{title}</h2>
              )}
              {description && <p className="text-xs text-slate-600 mt-0.5">{description}</p>}
            </div>
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">{actions}</div>
          )}
        </div>
      )}
      <div className={`min-w-0 ${padCls}`}>{children}</div>
      {footer && (
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/60 rounded-b-xl flex flex-wrap items-center justify-between gap-3">
          {footer}
        </div>
      )}
    </section>
  );
}

/* ============================================================================
   4. AdminStatusPill — WCAG AA contrast status badge
   ============================================================================ */
const PILL_TONES: Record<AdminTone, string> = {
  teal: 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/30',
  forest: 'bg-[#024526] text-white border-[#024526]',
  emerald: 'bg-emerald-50 text-emerald-900 border-emerald-200',
  amber: 'bg-amber-50 text-[#92400E] border-amber-200',
  rose: 'bg-red-50 text-red-800 border-red-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  sky: 'bg-sky-50 text-sky-900 border-sky-200',
};

const PILL_DOT_TONES: Record<AdminTone, string> = {
  teal: 'bg-[#0C6460]',
  forest: 'bg-emerald-300',
  emerald: 'bg-emerald-600',
  amber: 'bg-[#B45309]',
  rose: 'bg-red-600',
  slate: 'bg-slate-500',
  sky: 'bg-sky-600',
};

export function AdminStatusPill({
  label,
  tone = 'slate',
  dot = false,
}: {
  label: string;
  tone?: AdminTone;
  dot?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${PILL_TONES[tone]}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${PILL_DOT_TONES[tone]}`} aria-hidden="true" />}
      {label}
    </span>
  );
}

/* ============================================================================
   5. AdminEmptyState — Clean operational empty state
   ============================================================================ */
export function AdminEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center flex flex-col items-center justify-center">
      {icon && (
        <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-slate-100 text-slate-500 mb-3">
          {icon}
        </span>
      )}
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      {description && <p className="text-xs text-slate-600 mt-1 max-w-md">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ============================================================================
   6. AdminBackToTop — Scroll-aware Back-to-Top control for Admin scroll pane
   ============================================================================ */
export function AdminBackToTop({
  scrollContainerRef,
  scrollContainer,
  threshold = 320,
}: {
  scrollContainerRef?: RefObject<HTMLElement | null>;
  scrollContainer?: HTMLElement | null;
  threshold?: number;
}) {
  const [visible, setVisible] = useState(false);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const container = scrollContainer ?? scrollContainerRef?.current ?? null;
    const readScrollTop = () => (container ? container.scrollTop : window.scrollY);

    const onScroll = () => {
      const shouldShow = readScrollTop() > threshold;
      setVisible((prev) => {
        if (prev && !shouldShow && document.activeElement === buttonRef.current) {
          const main = document.getElementById('admin-main-content');
          main?.focus({ preventScroll: true });
        }
        return shouldShow;
      });
    };

    onScroll();
    const target: HTMLElement | Window = container ?? window;
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => target.removeEventListener('scroll', onScroll);
  }, [scrollContainer, scrollContainerRef, threshold]);

  const scrollToTop = () => {
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth';
    const container = scrollContainer ?? scrollContainerRef?.current ?? null;

    if (container) {
      container.scrollTo({ top: 0, behavior });
    } else {
      window.scrollTo({ top: 0, behavior });
    }
    const main = document.getElementById('admin-main-content');
    main?.focus({ preventScroll: true });
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={scrollToTop}
      aria-label="Back to top"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      className={`fixed bottom-6 right-6 z-40 inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#0C6460] text-white shadow-lg border border-white/20 hover:bg-[#094F4C] transition-[opacity,transform] duration-200 no-print focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2 ${
        visible ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-3 pointer-events-none'
      }`}
    >
      <ArrowUp className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

/* ============================================================================
   7. AdminCommandPalette — Ctrl+K / ⌘K native <dialog> command launcher
   ============================================================================ */
export interface CommandPaletteItem {
  id: string;
  label: string;
  group: string;
  keywords?: string;
  to?: string;
  icon?: ReactNode;
  onSelect?: () => void;
}

export function AdminCommandPalette({
  open,
  onClose,
  items,
}: {
  open: boolean;
  onClose: () => void;
  items: CommandPaletteItem[];
}) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const titleId = useId();
  const listboxId = useId();

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      `${item.label} ${item.group} ${item.keywords ?? ''}`.toLowerCase().includes(q)
    );
  }, [items, query]);

  const safeActiveIndex = filtered.length === 0 ? -1 : Math.min(activeIndex, filtered.length - 1);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setQuery('');
      setActiveIndex(0);
      dlg.showModal();
      setTimeout(() => inputRef.current?.focus(), 20);
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const handleClose = () => {
      dlg.returnValue = '';
      onClose();
    };
    dlg.addEventListener('close', handleClose);

    // Safari fallback for closedby="any"
    let cleanupFallback: (() => void) | undefined;
    if (
      typeof HTMLDialogElement !== 'undefined' &&
      !('closedBy' in HTMLDialogElement.prototype)
    ) {
      let outsideDown = false;
      const isOut = (e: PointerEvent) => {
        const r = dlg.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      const onDown = (e: PointerEvent) => {
        outsideDown = isOut(e);
      };
      const onUp = (e: PointerEvent) => {
        if (outsideDown && isOut(e) && dlg.open) dlg.close();
        outsideDown = false;
      };
      dlg.addEventListener('pointerdown', onDown);
      dlg.addEventListener('pointerup', onUp);
      cleanupFallback = () => {
        dlg.removeEventListener('pointerdown', onDown);
        dlg.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dlg.removeEventListener('close', handleClose);
      cleanupFallback?.();
    };
  }, [onClose]);

  const executeItem = (item: CommandPaletteItem) => {
    dialogRef.current?.close();
    if (item.onSelect) {
      item.onSelect();
    } else if (item.to) {
      navigate(item.to);
    }
  };

  const extraAttrs = { closedby: 'any' } as Record<string, unknown>;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="p-0 overflow-hidden bg-white text-slate-900 rounded-2xl border border-slate-200 shadow-2xl w-[min(38rem,calc(100vw-2rem))] max-w-none open:flex open:flex-col"
      style={{ maxInlineSize: 'calc(100vw - 2rem)' }}
      {...extraAttrs}
    >
      <h1 id={titleId} className="visually-hidden">
        Admin command palette
      </h1>
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[#0C6460]">
        <Search className="w-4 h-4 text-slate-500 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={
            safeActiveIndex >= 0 ? `${listboxId}-opt-${filtered[safeActiveIndex].id}` : undefined
          }
          aria-label="Jump to admin module or action"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIndex((prev) =>
                filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
              );
            } else if (e.key === 'Enter' && safeActiveIndex >= 0) {
              e.preventDefault();
              executeItem(filtered[safeActiveIndex]);
            }
          }}
          placeholder="Type a module, setting, or action…"
          className="flex-1 min-h-[40px] bg-transparent text-sm text-slate-900 placeholder:text-slate-400 rounded-md px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        />
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close command palette"
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <div
        id={listboxId}
        role="listbox"
        aria-label="Navigation commands"
        className="max-h-[min(24rem,55dvh)] overflow-y-auto overscroll-contain p-2 space-y-1"
      >
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            No matching modules or commands found.
          </p>
        ) : (
          filtered.map((item, idx) => {
            const isActive = idx === safeActiveIndex;
            return (
              <button
                key={item.id}
                id={`${listboxId}-opt-${item.id}`}
                type="button"
                role="option"
                aria-selected={isActive}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => executeItem(item)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                  isActive ? 'bg-[#EFFDFC] text-[#0C6460]' : 'text-slate-800 hover:bg-slate-50'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon && <span className="shrink-0">{item.icon}</span>}
                  <span className="font-medium truncate">{item.label}</span>
                </span>
                <span className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
                  <span>{item.group}</span>
                  {isActive && <CornerDownLeft className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />}
                </span>
              </button>
            );
          })
        )}
      </div>

      <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between text-[11px] text-slate-500">
        <span>Use arrow keys to navigate, Enter to open, Escape to close.</span>
        <span className="font-mono">Ctrl&nbsp;K</span>
      </div>
    </dialog>
  );
}

/* ============================================================================
   8. AdminPaginationBar & paginateItems — Reusable pagination + page size bar
   ============================================================================ */
export interface PaginatedSlice<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number
): PaginatedSlice<T> {
  const safeSize = Math.max(1, Math.floor(pageSize) || 10);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, totalItems);
  return {
    items: items.slice(startIndex, endIndex),
    page: safePage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    startIndex,
    endIndex,
  };
}

export interface AdminPaginationBarProps {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  sizeLabel?: string;
  ariaLabel?: string;
  className?: string;
}

export function AdminPaginationBar({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 100],
  itemLabel = 'records',
  sizeLabel = 'Rows per page',
  ariaLabel = 'Pagination',
  className = '',
}: AdminPaginationBarProps) {
  const pageSizeId = useId();
  const safeSize = Math.max(1, Math.floor(pageSize) || 10);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const safePage = Math.min(Math.max(1, Math.floor(page) || 1), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * safeSize + 1;
  const endIdx = Math.min(safePage * safeSize, totalItems);
  const fmt = (n: number) => n.toLocaleString('en-GH');

  const options = pageSizeOptions.includes(safeSize)
    ? pageSizeOptions
    : [...pageSizeOptions, safeSize].sort((a, b) => a - b);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
        <span>
          {totalItems === 0
            ? `Showing 0 of 0 ${itemLabel}`
            : `Showing ${fmt(startIdx)}–${fmt(endIdx)} of ${fmt(totalItems)} ${itemLabel}`}
        </span>

        <div className="flex items-center gap-2">
          <label htmlFor={pageSizeId} className="font-medium text-slate-600">
            {sizeLabel}
          </label>
          <select
            id={pageSizeId}
            value={safeSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            className="px-2.5 py-1 text-xs bg-white border border-slate-300 rounded-md text-slate-900 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            {options.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </div>
      </div>

      <nav aria-label={ariaLabel} className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(1)}
          aria-label="First page"
          className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <ChevronsLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          aria-label="Previous page"
          className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <ChevronLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <span className="px-3 text-xs font-semibold text-slate-700 tabular-nums">
          Page {fmt(safePage)} of {fmt(totalPages)}
        </span>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          aria-label="Next page"
          className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <ChevronRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          aria-label="Last page"
          className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
        >
          <ChevronsRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </nav>
    </div>
  );
}
