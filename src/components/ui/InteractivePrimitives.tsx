import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  X,
} from 'lucide-react';
import { formatNumber } from '../../lib/format';

/* ==========================================================================
   1. Accessible Tabs (Roving Tabindex + Arrow/Home/End + Non-Color Underline)
      Follows Modern Web Guidance `tabs` spec strictly.
   ========================================================================== */
export interface TabItem {
  id: string;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  content?: React.ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onChange?: (id: string) => void;
  ariaLabel: string;
  /** Default false for URL-synced or stateful tabs (activation on click/Enter/Space). */
  selectionFollowsFocus?: boolean;
  /** If true, hides the rendered tabpanels (useful when parent renders filtered content below). */
  tabsOnly?: boolean;
  className?: string;
  panelClassName?: string;
}

export function Tabs({
  items,
  value,
  defaultValue,
  onChange,
  ariaLabel,
  selectionFollowsFocus = false,
  tabsOnly = false,
  className = '',
  panelClassName = '',
}: TabsProps) {
  const baseId = useId();
  const [internalId, setInternalId] = useState<string>(defaultValue ?? items[0]?.id ?? '');
  const activeId = value ?? internalId;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectTab = useCallback(
    (nextId: string) => {
      if (value === undefined) setInternalId(nextId);
      onChange?.(nextId);
    },
    [value, onChange]
  );

  function handleKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (items.length === 0) return;
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (index + 1) % items.length;
    else if (e.key === 'ArrowLeft') nextIdx = (index - 1 + items.length) % items.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = items.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const target = tabRefs.current[nextIdx];
      target?.focus();
      target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      if (selectionFollowsFocus) {
        selectTab(items[nextIdx].id);
      }
    }
  }

  return (
    <div className={className}>
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="tsl-tablist border-b border-slate-200"
        {...({ focusgroup: 'tablist nomemory' } as Record<string, unknown>)}
      >
        {items.map((item, index) => {
          const selected = item.id === activeId;
          const tabId = `${baseId}-tab-${item.id}`;
          const panelId = `${baseId}-panel-${item.id}`;
          return (
            <button
              key={item.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={!tabsOnly && item.content !== undefined ? panelId : undefined}
              tabIndex={selected ? 0 : -1}
              onClick={() => {
                selectTab(item.id);
                tabRefs.current[index]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
              onKeyDown={(e) => handleKeyDown(e, index)}
              {...(selected ? ({ focusgroupstart: '' } as Record<string, unknown>) : {})}
              className={`tsl-tab inline-flex min-h-11 items-center gap-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors ${
                selected
                  ? 'text-[#0C6460]'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
              {typeof item.count === 'number' ? (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                    selected
                      ? 'bg-[#EFFDFC] text-[#0C6460]'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {formatNumber(item.count)}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {!tabsOnly
        ? items.map((item) => {
            if (item.content === undefined) return null;
            const selected = item.id === activeId;
            const tabId = `${baseId}-tab-${item.id}`;
            const panelId = `${baseId}-panel-${item.id}`;
            return (
              <div
                key={item.id}
                id={panelId}
                role="tabpanel"
                aria-labelledby={tabId}
                tabIndex={selected ? 0 : undefined}
                hidden={!selected}
              >
                <div className={`pt-5 ${panelClassName}`}>{item.content}</div>
              </div>
            );
          })
        : null}
    </div>
  );
}

/* ==========================================================================
   2. Native <details>/<summary> Accordion (Modern Web Guidance `accordion`)
      Never nests headings inside <summary>. Supports optional Expand/Collapse All.
   ========================================================================== */
export interface AccordionItem {
  id: string;
  title: string;
  meta?: string | null;
  content: React.ReactNode;
  defaultOpen?: boolean;
}

export interface AccordionProps {
  items: AccordionItem[];
  /** Optional group name for exclusive (one-at-a-time) behavior. Avoid unless needed. */
  exclusiveName?: string;
  allowExpandAll?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function Accordion({
  items,
  exclusiveName,
  allowExpandAll = false,
  ariaLabel,
  className = '',
}: AccordionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [allExpanded, setAllExpanded] = useState(
    () => items.length > 0 && items.every((item) => Boolean(item.defaultOpen))
  );

  const syncAllExpanded = useCallback(() => {
    const root = containerRef.current;
    if (!root) return;
    const detailsEls = Array.from(root.querySelectorAll<HTMLDetailsElement>(':scope > details'));
    setAllExpanded(detailsEls.length > 0 && detailsEls.every((d) => d.open));
  }, []);

  function toggleAll() {
    const root = containerRef.current;
    if (!root) return;
    const nextOpen = !allExpanded;
    const detailsEls = Array.from(root.querySelectorAll<HTMLDetailsElement>(':scope > details'));
    for (const d of detailsEls) {
      d.open = nextOpen;
    }
    setAllExpanded(nextOpen);
  }

  return (
    <div className={className} aria-label={ariaLabel}>
      {allowExpandAll && !exclusiveName && items.length > 1 ? (
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={toggleAll}
            aria-expanded={allExpanded}
            className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#0C6460] hover:text-[#0C6460]"
          >
            {allExpanded ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      ) : null}

      <div ref={containerRef} className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
        {items.map((item) => (
          <details
            key={item.id}
            name={exclusiveName}
            open={item.defaultOpen}
            onToggle={syncAllExpanded}
            className="tsl-accordion-item group"
          >
            <summary className="flex min-h-13 items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 sm:px-6 sm:text-base">
              <span className="flex min-w-0 items-center gap-3">
                <ChevronDown
                  className="tsl-accordion-chevron h-4 w-4 shrink-0 text-[#0C6460]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="min-w-0">{item.title}</span>
              </span>
              {item.meta ? (
                <span className="shrink-0 text-xs font-medium text-slate-500">{item.meta}</span>
              ) : null}
            </summary>
            <div className="px-5 pb-5 pl-12 text-sm leading-relaxed text-slate-700 sm:px-6 sm:pl-13">
              {item.content}
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}

/* ==========================================================================
   3. Accessible Pagination (Backward-Compatible + Per-Page Size & Summary)
   ========================================================================== */
export interface PaginationProps {
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
  pageSizeOptions?: number[];
  onPageSizeChange?: (size: number) => void;
  itemLabel?: string;
  alwaysShowSummary?: boolean;
  className?: string;
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  pageSizeOptions,
  onPageSizeChange,
  itemLabel,
  alwaysShowSummary = false,
  className = '',
}: PaginationProps) {
  const perPageId = useId();

  if (totalItems !== undefined && totalItems <= 0) return null;
  const safeTotalPages = Math.max(1, totalPages);
  if (safeTotalPages <= 1 && !alwaysShowSummary) return null;

  const safePage = Math.min(Math.max(1, page), safeTotalPages);

  const pages: (number | 'ellipsis')[] = [];
  if (safeTotalPages > 1) {
    for (let i = 1; i <= safeTotalPages; i++) {
      if (i === 1 || i === safeTotalPages || Math.abs(i - safePage) <= 1) {
        pages.push(i);
      } else if (pages[pages.length - 1] !== 'ellipsis') {
        pages.push('ellipsis');
      }
    }
  }

  const start =
    totalItems !== undefined && pageSize && pageSize > 0
      ? (safePage - 1) * pageSize + 1
      : null;
  const end =
    totalItems !== undefined && pageSize && pageSize > 0
      ? Math.min(totalItems, safePage * pageSize)
      : null;

  const showPageSizeSelector = Boolean(
    pageSizeOptions && pageSizeOptions.length > 1 && onPageSizeChange && pageSize !== undefined
  );

  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-col gap-4 border-t border-slate-200 pt-6 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        {start !== null && end !== null && totalItems !== undefined ? (
          <p className="text-xs font-medium text-slate-600 tabular-nums">
            Showing {formatNumber(start)}–{formatNumber(end)} of {formatNumber(totalItems)}
            {itemLabel ? ` ${itemLabel}` : ''}
          </p>
        ) : (
          <p className="text-xs font-medium text-slate-600 tabular-nums">
            Page {formatNumber(safePage)} of {formatNumber(safeTotalPages)}
          </p>
        )}

        {showPageSizeSelector && pageSizeOptions && onPageSizeChange ? (
          <div className="inline-flex items-center gap-2">
            <label htmlFor={perPageId} className="text-xs font-medium text-slate-600">
              Per page
            </label>
            <select
              id={perPageId}
              aria-label={itemLabel ? `${itemLabel} per page` : 'Items per page'}
              value={pageSize}
              onChange={(e) => {
                const next = Number(e.target.value);
                if (Number.isFinite(next) && next > 0) {
                  onPageSizeChange(next);
                }
              }}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 tabular-nums transition-colors hover:border-[#0C6460]"
            >
              {pageSizeOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {formatNumber(opt)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {safeTotalPages > 1 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            disabled={safePage <= 1}
            aria-label="Previous page"
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden sm:inline">Previous</span>
          </button>

          {pages.map((entry, idx) =>
            entry === 'ellipsis' ? (
              <span key={`el-${idx}`} aria-hidden="true" className="px-2 text-slate-500">
                …
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                onClick={() => onPageChange(entry)}
                aria-label={`Page ${entry}`}
                aria-current={entry === safePage ? 'page' : undefined}
                className={`inline-flex h-11 min-w-11 items-center justify-center rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors ${
                  entry === safePage
                    ? 'border-[#0C6460] bg-[#0C6460] text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-[#0C6460] hover:text-[#0C6460]'
                }`}
              >
                {formatNumber(entry)}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
            disabled={safePage >= safeTotalPages}
            aria-label="Next page"
            className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </nav>
  );
}

/* ==========================================================================
   3b. Shared Public List Controls Bar (Search + Multi-Facet Filters + Sort + Chips)
   ========================================================================== */
export interface ListFilterOption {
  value: string;
  label: string;
}

export interface ListFilterConfig {
  key: string;
  label: string;
  value: string;
  options: ListFilterOption[];
  onChange: (value: string) => void;
}

export interface ListSortOption {
  value: string;
  label: string;
}

export interface ListActiveChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export interface ListControlsBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  searchLabel?: string;
  filters?: ListFilterConfig[];
  sortValue?: string;
  sortOptions?: ListSortOption[];
  onSortChange?: (value: string) => void;
  sortLabel?: string;
  activeChips?: ListActiveChip[];
  onClearAll?: () => void;
  summaryText?: string;
  extraActions?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}

export function ListControlsBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search…',
  searchLabel = 'Search',
  filters = [],
  sortValue,
  sortOptions = [],
  onSortChange,
  sortLabel = 'Sort by',
  activeChips = [],
  onClearAll,
  summaryText,
  extraActions,
  ariaLabel = 'Search, filter, and sort results',
  className = '',
}: ListControlsBarProps) {
  const baseId = useId();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const searchId = `${baseId}-search`;
  const sortId = `${baseId}-sort`;
  const hasActiveChips = activeChips.length > 0;
  const showClearAll = Boolean(onClearAll && (hasActiveChips || searchValue.trim().length > 0));
  const showMetaRow = Boolean(summaryText || hasActiveChips || showClearAll);

  return (
    <search
      aria-label={ariaLabel}
      className={`rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] ${className}`}
    >
      <form
        onSubmit={(e) => e.preventDefault()}
        className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end"
      >
        {/* Instant Search Input */}
        <div className="min-w-0 flex-1 lg:min-w-[240px]">
          <label
            htmlFor={searchId}
            className="mb-1.5 block text-[11px] font-semibold tracking-[0.12em] text-slate-600 uppercase"
          >
            {searchLabel}
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              id={searchId}
              name="q"
              type="search"
              autoComplete="off"
              enterKeyHint="search"
              value={searchValue}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-500 transition-colors hover:border-slate-400 [&::-webkit-search-cancel-button]:hidden"
            />
            {searchValue.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  onSearchChange('');
                  searchInputRef.current?.focus();
                }}
                aria-label={`Clear ${searchLabel.toLowerCase()}`}
                className="absolute top-1/2 right-0 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-r-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Multi-Facet Dropdown Filters */}
        {filters.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-end lg:contents">
            {filters.map((filter) => {
              const filterId = `${baseId}-filter-${filter.key}`;
              return (
                <div
                  key={filter.key}
                  className="min-w-0 w-full sm:w-auto sm:min-w-[168px] lg:max-w-[230px]"
                >
                  <label
                    htmlFor={filterId}
                    className="mb-1.5 block text-[11px] font-semibold tracking-[0.12em] text-slate-600 uppercase"
                  >
                    {filter.label}
                  </label>
                  <select
                    id={filterId}
                    value={filter.value}
                    onChange={(e) => filter.onChange(e.target.value)}
                    className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400"
                  >
                    {filter.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Sort Selector */}
        {sortOptions.length > 0 && onSortChange ? (
          <div className="min-w-0 w-full sm:w-auto sm:min-w-[178px] lg:max-w-[230px]">
            <label
              htmlFor={sortId}
              className="mb-1.5 inline-flex items-center gap-1 text-[11px] font-semibold tracking-[0.12em] text-slate-600 uppercase"
            >
              <ArrowUpDown
                className="h-3.5 w-3.5 text-[#0C6460]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{sortLabel}</span>
            </label>
            <select
              id={sortId}
              value={sortValue ?? sortOptions[0]?.value ?? ''}
              onChange={(e) => onSortChange(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400"
            >
              {sortOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* Optional Extra Actions */}
        {extraActions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{extraActions}</div>
        ) : null}
      </form>

      {/* Live Summary, Removable Active Filter Chips & Clear All */}
      {showMetaRow ? (
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          {summaryText ? (
            <p
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className="text-xs font-medium text-slate-600 tabular-nums"
            >
              {summaryText}
            </p>
          ) : (
            <span />
          )}

          {hasActiveChips || showClearAll ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remove filter: ${chip.label}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#0C6460]/30 bg-[#EFFDFC] px-3.5 py-2 text-xs font-semibold text-[#024526] transition-colors hover:border-[#0C6460] hover:bg-[#d9faf6]"
                >
                  <span className="max-w-[220px] truncate">{chip.label}</span>
                  <X className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
                </button>
              ))}

              {showClearAll && onClearAll ? (
                <button
                  type="button"
                  onClick={onClearAll}
                  className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#0C6460] hover:text-[#0C6460]"
                >
                  Clear all filters
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </search>
  );
}

/* ==========================================================================
   4. Accessible Toast & Live Region System (Modern Web Guidance)
      Uses consistent region `role="region" aria-label="Notifications"`,
      `ariaNotify()` progressive enhancement + fallback `aria-live="polite"`.
   ========================================================================== */
export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone?: ToastTone;
  /** Set 0 to keep persistent until manually dismissed. Default 6000ms. */
  durationMs?: number;
}

interface ToastContextValue {
  notify: (toast: Omit<ToastMessage, 'id'>) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const pausedIdsRef = useRef<Set<string>>(new Set());
  const timersRef = useRef<Map<string, number>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
      pausedIdsRef.current.delete(id);
    },
    [clearTimer]
  );

  const scheduleDismiss = useCallback(
    (id: string, delayMs: number) => {
      if (delayMs <= 0) return;
      clearTimer(id);
      const handle = window.setTimeout(() => {
        timersRef.current.delete(id);
        if (!pausedIdsRef.current.has(id)) {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }
      }, delayMs);
      timersRef.current.set(id, handle);
    },
    [clearTimer]
  );

  const notify = useCallback(
    (input: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const item: ToastMessage = {
        id,
        tone: 'info',
        durationMs: 6000,
        ...input,
      };
      setToasts((prev) => [...prev.slice(-3), item]);

      const announcement = item.description ? `${item.title}. ${item.description}` : item.title;
      const docWithNotify = document as Document & {
        ariaNotify?: (text: string, opts?: { priority?: 'normal' | 'high' }) => void;
      };
      if (typeof docWithNotify.ariaNotify === 'function') {
        try {
          docWithNotify.ariaNotify(announcement, {
            priority: item.tone === 'error' ? 'high' : 'normal',
          });
        } catch {
          setLiveAnnouncement(announcement);
        }
      } else {
        setLiveAnnouncement(announcement);
      }

      if (item.durationMs && item.durationMs > 0) {
        scheduleDismiss(id, item.durationMs);
      }
      return id;
    },
    [scheduleDismiss]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const handle of timers.values()) {
        window.clearTimeout(handle);
      }
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!liveAnnouncement) return;
    const timer = window.setTimeout(() => setLiveAnnouncement(''), 4000);
    return () => window.clearTimeout(timer);
  }, [liveAnnouncement]);

  return (
    <ToastContext.Provider value={{ notify, dismiss }}>
      {children}

      {/* Pre-mounted accessible live region */}
      <div aria-live="polite" aria-atomic="true" className="visually-hidden">
        {liveAnnouncement}
      </div>

      {/* Persistent notification region */}
      <div
        role="region"
        aria-label="Notifications"
        className="no-print pointer-events-none fixed top-20 right-4 z-[var(--z-toast)] flex w-[min(23rem,calc(100vw-2rem))] flex-col gap-2.5"
      >
        {toasts.map((toast) => {
          const tone = toast.tone ?? 'info';
          const styles: Record<ToastTone, string> = {
            info: 'border-[#0C6460]/30 bg-white text-slate-900',
            success: 'border-emerald-300 bg-emerald-50 text-[#024526]',
            warning: 'border-amber-300 bg-amber-50 text-amber-950',
            error: 'border-rose-300 bg-rose-50 text-rose-950',
          };
          const Icon =
            tone === 'success'
              ? CheckCircle2
              : tone === 'error' || tone === 'warning'
                ? AlertCircle
                : Info;

          const pauseToast = () => {
            pausedIdsRef.current.add(toast.id);
            clearTimer(toast.id);
          };
          const resumeToast = () => {
            pausedIdsRef.current.delete(toast.id);
            if (toast.durationMs && toast.durationMs > 0) {
              scheduleDismiss(toast.id, Math.min(toast.durationMs, 3500));
            }
          };

          return (
            <div
              key={toast.id}
              onMouseEnter={pauseToast}
              onMouseLeave={resumeToast}
              onFocus={pauseToast}
              onBlur={resumeToast}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-4 shadow-[var(--shadow-md)] ${styles[tone]}`}
            >
              <Icon className="mt-0.5 h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-semibold">{toast.title}</p>
                {toast.description ? (
                  <p className="mt-0.5 text-xs opacity-90">{toast.description}</p>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label="Dismiss notification"
                className="inline-flex h-11 w-11 -mt-1.5 -mr-1.5 shrink-0 items-center justify-center rounded-lg opacity-75 transition-opacity hover:opacity-100"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      notify: () => '',
      dismiss: () => undefined,
    };
  }
  return ctx;
}
