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
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Info,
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
   3. Accessible Pagination
   ========================================================================== */
export interface PaginationProps {
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
  className?: string;
}

export function Pagination({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  className = '',
}: PaginationProps) {
  if (totalPages <= 1) return null;

  const pages: (number | 'ellipsis')[] = [];
  for (let i = 1; i <= totalPages; i++) {
    if (i === 1 || i === totalPages || Math.abs(i - page) <= 1) {
      pages.push(i);
    } else if (pages[pages.length - 1] !== 'ellipsis') {
      pages.push('ellipsis');
    }
  }

  const start = totalItems && pageSize ? (page - 1) * pageSize + 1 : null;
  const end = totalItems && pageSize ? Math.min(totalItems, page * pageSize) : null;

  return (
    <nav
      aria-label="Pagination"
      className={`flex flex-col items-center justify-between gap-4 border-t border-slate-200 pt-6 sm:flex-row ${className}`}
    >
      {start !== null && end !== null && totalItems !== undefined ? (
        <p className="text-xs font-medium text-slate-600 tabular-nums">
          Showing {formatNumber(start)}–{formatNumber(end)} of {formatNumber(totalItems)}
        </p>
      ) : (
        <p className="text-xs font-medium text-slate-600 tabular-nums">
          Page {formatNumber(page)} of {formatNumber(totalPages)}
        </p>
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page <= 1}
          aria-label="Previous page"
          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          <span className="hidden sm:inline">Previous</span>
        </button>

        {pages.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span key={`el-${idx}`} aria-hidden="true" className="px-2 text-slate-400">
              …
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              aria-label={`Page ${entry}`}
              aria-current={entry === page ? 'page' : undefined}
              className={`inline-flex h-11 min-w-11 items-center justify-center rounded-lg border px-3 text-xs font-semibold tabular-nums transition-colors ${
                entry === page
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
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          disabled={page >= totalPages}
          aria-label="Next page"
          className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span className="hidden sm:inline">Next</span>
          <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </nav>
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
