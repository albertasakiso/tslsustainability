import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Briefcase,
  Calendar,
  CheckCheck,
  CreditCard,
  FileCheck2,
  Inbox,
  RefreshCw,
  Shield,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  AdminNotificationCategory,
  AdminNotificationItem,
  AdminNotificationSeverity,
} from './AdminContext';

export interface AdminNotificationsPopoverProps {
  notifications: AdminNotificationItem[];
  unreadCount: number;
  realtimeLive: boolean;
  loading?: boolean;
  onSelectNotification: (item: AdminNotificationItem) => void;
  onMarkAllRead: () => void | Promise<void>;
  onRefresh?: () => void | Promise<void>;
}

type FilterKey = 'all' | 'registrations' | 'payments' | 'disputes' | 'inquiries';

const FILTER_OPTIONS: ReadonlyArray<{ key: FilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'registrations', label: 'Registrations' },
  { key: 'payments', label: 'Payments' },
  { key: 'disputes', label: 'Disputes' },
  { key: 'inquiries', label: 'Inquiries' },
];

function matchesFilter(category: AdminNotificationCategory, filter: FilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'registrations') return category === 'registration' || category === 'attendance';
  if (filter === 'payments') return category === 'payment' || category === 'receipt';
  if (filter === 'disputes') return category === 'dispute';
  if (filter === 'inquiries') {
    return category === 'inquiry' || category === 'career' || category === 'compliance';
  }
  return true;
}

function formatRelativeTime(iso: string, nowMs: number): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '';
  const diffSeconds = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSeconds < 45) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(parsed));
  } catch {
    return iso.slice(0, 10);
  }
}

function getCategoryVisuals(
  category: AdminNotificationCategory,
  severity: AdminNotificationSeverity
): { icon: typeof Bell; containerClass: string } {
  const iconMap: Record<AdminNotificationCategory, typeof Bell> = {
    registration: Calendar,
    attendance: UserCheck,
    payment: CreditCard,
    receipt: FileCheck2,
    dispute: AlertTriangle,
    inquiry: Inbox,
    career: Briefcase,
    compliance: Shield,
    system: Bell,
  };

  const icon = iconMap[category] ?? Bell;

  if (severity === 'urgent' || category === 'dispute') {
    return { icon, containerClass: 'bg-red-50 text-red-700 border-red-200' };
  }
  if (severity === 'success' || category === 'payment' || category === 'receipt') {
    return { icon, containerClass: 'bg-emerald-50 text-[#024526] border-emerald-200' };
  }
  if (severity === 'warning' || category === 'inquiry' || category === 'compliance') {
    return { icon, containerClass: 'bg-amber-50 text-[#92400E] border-amber-200' };
  }
  if (category === 'career') {
    return { icon, containerClass: 'bg-sky-50 text-sky-800 border-sky-200' };
  }
  if (category === 'registration' || category === 'attendance') {
    return { icon, containerClass: 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/25' };
  }
  return { icon, containerClass: 'bg-slate-100 text-slate-700 border-slate-200' };
}

export function AdminNotificationsPopover({
  notifications,
  unreadCount,
  realtimeLive,
  loading = false,
  onSelectNotification,
  onMarkAllRead,
  onRefresh,
}: AdminNotificationsPopoverProps) {
  const panelId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [markingAll, setMarkingAll] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Keep relative timestamps fresh while the panel is open
  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [open]);

  // Dismiss on Escape or outside click
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  const displayedNotifications = useMemo(
    () => notifications.slice(0, 40).filter((item) => matchesFilter(item.category, activeFilter)),
    [notifications, activeFilter]
  );

  const unreadByFilter = useMemo(() => {
    const counts: Record<FilterKey, number> = {
      all: 0,
      registrations: 0,
      payments: 0,
      disputes: 0,
      inquiries: 0,
    };
    for (const item of notifications) {
      if (item.is_read) continue;
      counts.all += 1;
      if (matchesFilter(item.category, 'registrations')) counts.registrations += 1;
      if (matchesFilter(item.category, 'payments')) counts.payments += 1;
      if (matchesFilter(item.category, 'disputes')) counts.disputes += 1;
      if (matchesFilter(item.category, 'inquiries')) counts.inquiries += 1;
    }
    return counts;
  }, [notifications]);

  const badgeLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  const handleMarkAll = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setMarkingAll(false);
    }
  };

  const handleRowClick = (item: AdminNotificationItem) => {
    setOpen(false);
    onSelectNotification(item);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        aria-label={
          unreadCount > 0
            ? `Open live activity and notifications (${unreadCount} unread)`
            : 'Open live activity and notifications'
        }
        title="Live Activity & Notifications"
        className={`relative inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
          open
            ? 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/40'
            : unreadCount > 0
              ? 'bg-amber-50/80 text-slate-900 border-amber-200 hover:bg-amber-100/70'
              : 'bg-white text-slate-600 border-slate-200 hover:text-slate-900 hover:bg-slate-50'
        }`}
      >
        <Bell className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
        {unreadCount > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1.5 rounded-full bg-[#B45309] text-white text-[10px] font-bold tabular-nums leading-none inline-flex items-center justify-center ring-2 ring-white"
          >
            {badgeLabel}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Live Activity & Notifications"
          className="fixed inset-x-3 top-[68px] sm:absolute sm:inset-x-auto sm:top-full sm:right-0 sm:mt-2 sm:w-[420px] max-h-[min(78dvh,580px)] flex flex-col bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden z-50"
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Live Activity &amp; Notifications
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                    realtimeLive
                      ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      : 'bg-amber-50 text-[#92400E] border-amber-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      realtimeLive ? 'bg-emerald-600' : 'bg-[#B45309]'
                    }`}
                    aria-hidden="true"
                  />
                  {realtimeLive ? 'Live' : 'Syncing'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                aria-label="Close notifications panel"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-slate-600 tabular-nums">
                {unreadCount > 0
                  ? `${unreadCount} unread item${unreadCount === 1 ? '' : 's'}`
                  : 'All notifications read'}
              </p>

              <div className="flex items-center gap-1">
                {onRefresh && (
                  <button
                    type="button"
                    onClick={() => void onRefresh()}
                    disabled={loading}
                    aria-label="Refresh notifications"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loading ? 'motion-safe:animate-spin' : ''}`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleMarkAll()}
                  disabled={markingAll || unreadCount === 0}
                  className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 text-xs font-semibold text-[#0C6460] hover:bg-[#EFFDFC] rounded-lg transition-colors disabled:opacity-40 disabled:hover:bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <CheckCheck className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>{markingAll ? 'Updating…' : 'Mark all read'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Category Filter Pills */}
          <div
            role="tablist"
            aria-label="Filter notifications by category"
            className="px-3 py-2 border-b border-slate-200 bg-white flex items-center gap-1.5 overflow-x-auto shrink-0"
          >
            {FILTER_OPTIONS.map((opt) => {
              const selected = activeFilter === opt.key;
              const filterUnread = unreadByFilter[opt.key];
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveFilter(opt.key)}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                    selected
                      ? 'bg-[#0C6460] text-white border-[#0C6460]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span>{opt.label}</span>
                  {filterUnread > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums leading-none ${
                        selected
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-[#92400E]'
                      }`}
                    >
                      {filterUnread > 99 ? '99+' : filterUnread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Notification Feed */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-100">
            {displayedNotifications.length === 0 ? (
              <div className="px-6 py-10 text-center space-y-2.5">
                <span className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-slate-100 text-slate-500 mx-auto">
                  <Bell className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900">
                    {notifications.length === 0
                      ? 'No live notifications yet'
                      : 'No notifications in this category'}
                  </p>
                  <p className="text-xs text-slate-600 max-w-xs mx-auto leading-relaxed">
                    {notifications.length === 0
                      ? 'Incoming event registrations, confirmed payments, disputes, and inquiries appear here automatically.'
                      : 'Switch back to All to review recent activity across all operational modules.'}
                  </p>
                </div>
                {activeFilter !== 'all' && notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveFilter('all')}
                    className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    Show all activity
                  </button>
                )}
              </div>
            ) : (
              <ul role="list" className="divide-y divide-slate-100">
                {displayedNotifications.map((item) => {
                  const { icon: Icon, containerClass } = getCategoryVisuals(
                    item.category,
                    item.severity
                  );
                  const relativeTime = formatRelativeTime(item.created_at, nowMs);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleRowClick(item)}
                        className={`w-full text-left px-4 py-3 min-h-[44px] flex items-start gap-3 transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0C6460] ${
                          item.is_read ? 'bg-white' : 'bg-[#EFFDFC]/50'
                        }`}
                      >
                        <span
                          className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border shrink-0 mt-0.5 ${containerClass}`}
                        >
                          <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        </span>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p
                              className={`text-xs leading-snug ${
                                item.is_read
                                  ? 'font-medium text-slate-800'
                                  : 'font-bold text-slate-950'
                              }`}
                            >
                              {item.title}
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                              {relativeTime && (
                                <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                                  {relativeTime}
                                </span>
                              )}
                              {!item.is_read && (
                                <span
                                  className="w-2 h-2 rounded-full bg-[#0C6460] shrink-0"
                                  aria-label="Unread"
                                />
                              )}
                            </div>
                          </div>
                          <p className="text-xs text-slate-600 mt-0.5 line-clamp-2 leading-relaxed">
                            {item.body}
                          </p>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
