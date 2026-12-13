import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Accessibility,
  Archive,
  CheckCircle2,
  Clock,
  Cookie,
  Download,
  ExternalLink,
  Mail,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import type { AccessibilityFeedbackStatus, TableRow } from '../../../lib/database.types';
import { useAdmin } from '../../../components/admin/AdminContext';
import { AdminDataTable, type BulkAction, type TableColumn } from '../../../components/admin/AdminDataTable';
import { AdminDialog, ConfirmDialog } from '../../../components/admin/AdminDialog';
import {
  AdminKpiCard,
  AdminKpiGrid,
  AdminPageHeader,
  AdminSectionCard,
  AdminStatusPill,
  type AdminTone,
} from '../../../components/admin/AdminPrimitives';
import {
  asRecord,
  exportToCsv,
  formatDate,
  formatNumber,
  formatPercent,
  logAudit,
} from '../../../components/admin/adminUtils';

type FeedbackRow = TableRow<'accessibility_feedback'>;
type ConsentRow = TableRow<'cookie_consents'>;
type StaffRow = Pick<TableRow<'user_profiles'>, 'id' | 'full_name' | 'email' | 'role'>;
type ComplianceTab = 'accessibility' | 'consents';

const FEEDBACK_STATUS_META: Record<
  AccessibilityFeedbackStatus,
  { label: string; tone: AdminTone }
> = {
  new: { label: 'New', tone: 'amber' },
  in_progress: { label: 'Reviewing', tone: 'sky' },
  resolved: { label: 'Resolved', tone: 'emerald' },
  archived: { label: 'Dismissed', tone: 'slate' },
};

function parseConsentCategories(raw: ConsentRow['categories']): {
  necessary: boolean;
  analytics: boolean;
  marketing: boolean;
} {
  const rec = asRecord(raw);
  return {
    necessary: rec.necessary !== false,
    analytics: rec.analytics === true,
    marketing: rec.marketing === true,
  };
}

function isEmailAddress(val: string | null | undefined): boolean {
  return Boolean(val && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val.trim()));
}

function isSafeHref(url: string): boolean {
  const trimmed = url.trim();
  return trimmed.startsWith('/') || /^https?:\/\//i.test(trimmed);
}

export function ComplianceManager() {
  const { actor, hasPermission, isSuperAdmin, notify } = useAdmin();
  const [searchParams, setSearchParams] = useSearchParams();
  const rawTab = searchParams.get('tab');
  const activeTab: ComplianceTab = rawTab === 'consents' ? 'consents' : 'accessibility';

  const canManageAccessibility = isSuperAdmin || hasPermission('accessibility.manage');
  const canDeleteFeedback = isSuperAdmin || actor.role === 'admin';
  const fid = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const [loading, setLoading] = useState(true);
  const [feedbackRows, setFeedbackRows] = useState<FeedbackRow[]>([]);
  const [consentRows, setConsentRows] = useState<ConsentRow[]>([]);
  const [staff, setStaff] = useState<StaffRow[]>([]);

  // Accessibility triage modal
  const [selectedFeedback, setSelectedFeedback] = useState<FeedbackRow | null>(null);
  const [triageStatus, setTriageStatus] = useState<AccessibilityFeedbackStatus>('new');
  const [triageAssignedTo, setTriageAssignedTo] = useState<string>('');
  const [triageNotes, setTriageNotes] = useState<string>('');
  const [savingTriage, setSavingTriage] = useState(false);

  // Single & Bulk delete confirmations (accessibility_feedback only; cookie_consents stays append-only)
  const [deleteTarget, setDeleteTarget] = useState<FeedbackRow | null>(null);
  const [bulkDeleteState, setBulkDeleteState] = useState<{
    rows: FeedbackRow[];
    clear: () => void;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [fbRes, ccRes, staffRes] = await Promise.all([
        supabase
          .from('accessibility_feedback')
          .select('*')
          .order('created_at', { ascending: false }),
        supabase
          .from('cookie_consents')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(2000),
        supabase
          .from('user_profiles')
          .select('id, full_name, email, role')
          .neq('role', 'member')
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
      ]);

      if (fbRes.error) notify('error', `Accessibility feedback: ${fbRes.error.message}`);
      else setFeedbackRows(fbRes.data ?? []);

      if (ccRes.error) notify('error', `Cookie consent ledger: ${ccRes.error.message}`);
      else setConsentRows(ccRes.data ?? []);

      if (!staffRes.error) setStaff(staffRes.data ?? []);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to load compliance records.');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const setTab = (tab: ComplianceTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };

  const tabItems: { key: ComplianceTab; label: string; count: number; icon: typeof Accessibility }[] = [
    {
      key: 'accessibility',
      label: 'Accessibility Feedback Inbox',
      count: feedbackRows.length,
      icon: Accessibility,
    },
    {
      key: 'consents',
      label: 'Act 843 Cookie Consent Ledger',
      count: consentRows.length,
      icon: Cookie,
    },
  ];

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx = idx;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabItems.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabItems.length) % tabItems.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = tabItems.length - 1;
    else return;

    e.preventDefault();
    tabRefs.current[nextIdx]?.focus();
    setTab(tabItems[nextIdx].key);
  };

  const openTriageDialog = (row: FeedbackRow) => {
    setSelectedFeedback(row);
    setTriageStatus(row.status);
    setTriageAssignedTo(row.assigned_to ?? '');
    setTriageNotes(row.resolution_notes ?? '');
  };

  const handleQuickFeedbackStatus = async (
    row: FeedbackRow,
    status: AccessibilityFeedbackStatus
  ) => {
    if (!canManageAccessibility) {
      notify('error', 'Your account has read-only compliance access.');
      return;
    }
    const { error } = await supabase
      .from('accessibility_feedback')
      .update({ status })
      .eq('id', row.id);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'accessibility_feedback.status_update',
      entityType: 'accessibility_feedback',
      entityId: row.id,
      summary: `Set accessibility report on ${row.page_url} to ${FEEDBACK_STATUS_META[status].label}`,
      metadata: { status, page_url: row.page_url },
    });
    notify('success', `Marked report as ${FEEDBACK_STATUS_META[status].label}.`);
    await loadData();
  };

  const handleSaveTriage = async () => {
    if (!selectedFeedback) return;
    if (!canManageAccessibility) {
      notify('error', 'Your account has read-only compliance access.');
      return;
    }
    setSavingTriage(true);
    try {
      const patch = {
        status: triageStatus,
        assigned_to: triageAssignedTo || null,
        resolution_notes: triageNotes.trim() || null,
      };
      const { error } = await supabase
        .from('accessibility_feedback')
        .update(patch)
        .eq('id', selectedFeedback.id);
      if (error) throw error;

      await logAudit(actor, {
        action: 'accessibility_feedback.triage',
        entityType: 'accessibility_feedback',
        entityId: selectedFeedback.id,
        summary: `Updated accessibility triage on ${selectedFeedback.page_url} (${FEEDBACK_STATUS_META[triageStatus].label})`,
        metadata: {
          status: triageStatus,
          assigned_to: patch.assigned_to,
          has_resolution_notes: Boolean(patch.resolution_notes),
        },
      });
      notify('success', 'Accessibility triage saved.');
      setSelectedFeedback(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save triage changes.');
    } finally {
      setSavingTriage(false);
    }
  };

  const handleBulkFeedbackStatus = async (
    rows: FeedbackRow[],
    status: AccessibilityFeedbackStatus,
    clearSelection: () => void
  ) => {
    if (!canManageAccessibility) {
      notify('error', 'Your account has read-only compliance access.');
      return;
    }
    const ids = rows.map((r) => r.id);
    const { error } = await supabase
      .from('accessibility_feedback')
      .update({ status })
      .in('id', ids);
    if (error) {
      notify('error', error.message);
      return;
    }
    await logAudit(actor, {
      action: 'accessibility_feedback.bulk_status',
      entityType: 'accessibility_feedback',
      summary: `Marked ${ids.length} accessibility report(s) as ${FEEDBACK_STATUS_META[status].label}`,
      metadata: { count: ids.length, status, ids },
    });
    notify(
      'success',
      `Updated ${ids.length} accessibility report${ids.length === 1 ? '' : 's'} to ${FEEDBACK_STATUS_META[status].label}.`
    );
    clearSelection();
    await loadData();
  };

  const handleDeleteFeedback = async () => {
    if (!deleteTarget || !canDeleteFeedback) return;
    setDeleting(true);
    try {
      const { error } = await supabase
        .from('accessibility_feedback')
        .delete()
        .eq('id', deleteTarget.id);
      if (error) throw error;
      await logAudit(actor, {
        action: 'accessibility_feedback.delete',
        entityType: 'accessibility_feedback',
        entityId: deleteTarget.id,
        summary: `Deleted accessibility report on ${deleteTarget.page_url}`,
        metadata: { page_url: deleteTarget.page_url, status: deleteTarget.status },
      });
      notify('success', `Deleted accessibility report for “${deleteTarget.page_url}”.`);
      if (selectedFeedback?.id === deleteTarget.id) {
        setSelectedFeedback(null);
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete accessibility report.');
    } finally {
      setDeleting(false);
    }
  };

  const handleBulkDeleteFeedback = async () => {
    if (!bulkDeleteState || !canDeleteFeedback) return;
    setDeleting(true);
    try {
      const ids = bulkDeleteState.rows.map((r) => r.id);
      const { error } = await supabase
        .from('accessibility_feedback')
        .delete()
        .in('id', ids);
      if (error) throw error;
      await logAudit(actor, {
        action: 'accessibility_feedback.bulk_delete',
        entityType: 'accessibility_feedback',
        summary: `Deleted ${ids.length} accessibility feedback report(s)`,
        metadata: { count: ids.length, ids },
      });
      notify(
        'success',
        `Deleted ${ids.length} accessibility report${ids.length === 1 ? '' : 's'}.`
      );
      bulkDeleteState.clear();
      setBulkDeleteState(null);
      await loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Bulk delete failed.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportConsentComplianceCsv = async () => {
    const headers = [
      'Consent Record ID',
      'Anonymous Visitor ID',
      'Policy Version',
      'Necessary',
      'Analytics Opt-In',
      'Marketing Opt-In',
      'User-Agent Hash (SHA-256)',
      'Recorded At (ISO)',
    ];
    const matrix = consentRows.map((r) => {
      const cats = parseConsentCategories(r.categories);
      return [
        r.id,
        r.anonymous_id,
        r.policy_version,
        cats.necessary ? 'Yes' : 'No',
        cats.analytics ? 'Yes' : 'No',
        cats.marketing ? 'Yes' : 'No',
        r.user_agent_hash ?? '',
        r.created_at,
      ];
    });
    exportToCsv(
      `tsl-act843-cookie-consents-${new Date().toISOString().slice(0, 10)}.csv`,
      headers,
      matrix
    );
    await logAudit(actor, {
      action: 'cookie_consents.export_csv',
      entityType: 'cookie_consents',
      summary: `Exported ${consentRows.length} Act 843 cookie consent record(s) to CSV`,
      metadata: { record_count: consentRows.length },
    });
    notify('success', `Exported ${formatNumber(consentRows.length)} consent records.`);
  };

  // Computed KPI aggregates — strictly from real Supabase rows
  const feedbackStats = useMemo(() => {
    let newCount = 0;
    let reviewingCount = 0;
    let resolvedCount = 0;
    let dismissedCount = 0;
    for (const r of feedbackRows) {
      if (r.status === 'new') newCount += 1;
      else if (r.status === 'in_progress') reviewingCount += 1;
      else if (r.status === 'resolved') resolvedCount += 1;
      else dismissedCount += 1;
    }
    return { newCount, reviewingCount, resolvedCount, dismissedCount };
  }, [feedbackRows]);

  const consentStats = useMemo(() => {
    let analyticsCount = 0;
    let marketingCount = 0;
    let necessaryOnlyCount = 0;
    const versions = new Set<string>();
    for (const r of consentRows) {
      versions.add(r.policy_version);
      const cats = parseConsentCategories(r.categories);
      if (cats.analytics) analyticsCount += 1;
      if (cats.marketing) marketingCount += 1;
      if (!cats.analytics && !cats.marketing) necessaryOnlyCount += 1;
    }
    return {
      total: consentRows.length,
      analyticsCount,
      marketingCount,
      necessaryOnlyCount,
      policyVersions: Array.from(versions).sort().reverse(),
    };
  }, [consentRows]);

  const staffNameMap = useMemo(() => new Map(staff.map((s) => [s.id, s.full_name])), [staff]);

  const feedbackColumns: TableColumn<FeedbackRow>[] = [
    {
      key: 'page_url',
      label: 'Page & Issue Summary',
      sortable: true,
      isRowHeader: true,
      exportValue: (r) => `${r.page_url} — ${r.message}`,
      render: (r) => (
        <div className="max-w-[200px] min-w-0">
          <p className="font-mono text-xs font-semibold text-[#0C6460] truncate" title={r.page_url}>
            {r.page_url}
          </p>
          <p className="text-xs text-slate-700 line-clamp-2 mt-0.5">{r.message}</p>
        </div>
      ),
    },
    {
      key: 'assistive_tech',
      label: 'Assistive Tech',
      sortable: true,
      render: (r) => (
        <span
          className="text-xs text-slate-700 block max-w-[115px] truncate"
          title={r.assistive_tech || 'Not specified'}
        >
          {r.assistive_tech || 'Not specified'}
        </span>
      ),
    },
    {
      key: 'contact',
      label: 'Reporter',
      sortable: true,
      render: (r) =>
        isEmailAddress(r.contact) ? (
          <a
            href={`mailto:${encodeURIComponent(r.contact!.trim())}?subject=${encodeURIComponent(`Re: Accessibility Feedback (${r.page_url})`)}`}
            className="text-xs font-medium text-[#0C6460] hover:underline block max-w-[130px] truncate"
            title={r.contact!}
          >
            {r.contact}
          </a>
        ) : (
          <span className="text-xs text-slate-600 block max-w-[130px] truncate">
            {r.contact || 'Anonymous'}
          </span>
        ),
    },
    {
      key: 'status',
      label: 'Status & Owner',
      sortable: true,
      exportValue: (r) =>
        `${FEEDBACK_STATUS_META[r.status]?.label ?? r.status}${r.assigned_to ? ` (${staffNameMap.get(r.assigned_to) ?? r.assigned_to})` : ''}`,
      render: (r) => (
        <div className="space-y-1">
          {canManageAccessibility ? (
            <select
              aria-label={`Triage status for report on ${r.page_url}`}
              value={r.status}
              onChange={(e) =>
                void handleQuickFeedbackStatus(r, e.target.value as AccessibilityFeedbackStatus)
              }
              className="min-h-[44px] px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-lg text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              <option value="new">New</option>
              <option value="in_progress">Reviewing</option>
              <option value="resolved">Resolved</option>
              <option value="archived">Dismissed</option>
            </select>
          ) : (
            <AdminStatusPill
              label={FEEDBACK_STATUS_META[r.status]?.label ?? r.status}
              tone={FEEDBACK_STATUS_META[r.status]?.tone ?? 'slate'}
              dot
            />
          )}
          {r.assigned_to && (
            <p className="text-[11px] text-slate-600 truncate max-w-[125px]">
              {staffNameMap.get(r.assigned_to) ?? 'Staff'}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'created_at',
      label: 'Submitted',
      sortable: true,
      numeric: true,
      className: 'px-2.5',
      exportValue: (r) => formatDate(r.created_at, true),
      render: (r) => (
        <span
          className="text-xs text-slate-600 whitespace-nowrap"
          title={formatDate(r.created_at, true)}
        >
          {formatDate(r.created_at)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      align: 'right',
      className: 'px-2.5',
      render: (r) => (
        <div className="inline-flex items-center gap-1 whitespace-nowrap">
          <button
            type="button"
            onClick={() => openTriageDialog(r)}
            className="inline-flex items-center justify-center min-h-[44px] px-3 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 rounded-lg hover:bg-emerald-100/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Triage
          </button>
          {canDeleteFeedback && (
            <button
              type="button"
              onClick={() => setDeleteTarget(r)}
              aria-label={`Delete accessibility report on ${r.page_url}`}
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
            >
              <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          )}
        </div>
      ),
    },
  ];

  const feedbackBulkActions: BulkAction<FeedbackRow>[] = [
    ...(canManageAccessibility
      ? ([
          {
            label: 'Mark Reviewing',
            variant: 'amber',
            icon: <Clock className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => handleBulkFeedbackStatus(rows, 'in_progress', clear),
          },
          {
            label: 'Mark Resolved',
            variant: 'primary',
            icon: <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => handleBulkFeedbackStatus(rows, 'resolved', clear),
          },
          {
            label: 'Mark Dismissed',
            variant: 'default',
            icon: <Archive className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => handleBulkFeedbackStatus(rows, 'archived', clear),
          },
        ] as BulkAction<FeedbackRow>[])
      : []),
    ...(canDeleteFeedback
      ? ([
          {
            label: 'Delete Selected',
            variant: 'danger',
            icon: <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />,
            onClick: (rows, clear) => setBulkDeleteState({ rows, clear }),
          },
        ] as BulkAction<FeedbackRow>[])
      : []),
  ];

  const consentColumns: TableColumn<ConsentRow>[] = [
    {
      key: 'anonymous_id',
      label: 'Anonymous Consent ID',
      sortable: true,
      isRowHeader: true,
      render: (r) => (
        <span
          className="font-mono text-xs font-semibold text-slate-900 block max-w-[200px] truncate"
          title={r.anonymous_id}
          translate="no"
        >
          {r.anonymous_id}
        </span>
      ),
    },
    {
      key: 'policy_version',
      label: 'Policy Version',
      sortable: true,
      render: (r) => <AdminStatusPill label={`v${r.policy_version}`} tone="teal" />,
    },
    {
      key: 'categories',
      label: 'Consent Categories',
      exportValue: (r) => {
        const c = parseConsentCategories(r.categories);
        return `Necessary: ${c.necessary ? 'Yes' : 'No'}; Analytics: ${c.analytics ? 'Yes' : 'No'}; Marketing: ${c.marketing ? 'Yes' : 'No'}`;
      },
      render: (r) => {
        const cats = parseConsentCategories(r.categories);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <AdminStatusPill label="Necessary" tone="emerald" dot />
            <AdminStatusPill
              label={cats.analytics ? 'Analytics: On' : 'Analytics: Off'}
              tone={cats.analytics ? 'teal' : 'slate'}
            />
            <AdminStatusPill
              label={cats.marketing ? 'Marketing: On' : 'Marketing: Off'}
              tone={cats.marketing ? 'sky' : 'slate'}
            />
          </div>
        );
      },
    },
    {
      key: 'user_agent_hash',
      label: 'User-Agent Hash',
      render: (r) => (
        <span
          className="font-mono text-xs text-slate-600"
          title={r.user_agent_hash ?? 'Unavailable'}
          translate="no"
        >
          {r.user_agent_hash ? `${r.user_agent_hash.slice(0, 12)}…` : '—'}
        </span>
      ),
    },
    {
      key: 'created_at',
      label: 'Recorded',
      sortable: true,
      numeric: true,
      render: (r) => <span className="text-xs text-slate-600">{formatDate(r.created_at, true)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <AdminPageHeader
        eyebrow="Governance & Statutory Compliance"
        title="Compliance & Accessibility"
        description="Manage WCAG 2.2 AA accessibility reports and audit Ghana Data Protection Act, 2012 (Act 843) cookie consent records."
        breadcrumbs={[
          { label: 'Overview', to: '/admin' },
          { label: 'Compliance & Accessibility' },
        ]}
        badge={<AdminStatusPill label="Act 843 & WCAG 2.2 AA" tone="teal" dot />}
        actions={
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RefreshCw
              className={`w-4 h-4 ${loading ? 'motion-safe:animate-spin' : ''}`}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Refresh Records
          </button>
        }
      />

      {/* Accessible Single-Row Tablist */}
      <div
        role="tablist"
        aria-label="Compliance modules"
        className="tsl-tablist gap-2 border-b border-slate-200 pb-0"
      >
        {tabItems.map((tab, idx) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              id={`${fid}-tab-${tab.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(tab.key)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`tsl-tab inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                selected
                  ? 'text-[#0C6460] bg-[#EFFDFC]/60'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{tab.label}</span>
              <span className="px-2 py-0.5 text-xs rounded-full bg-white border border-slate-200 text-slate-700 tabular-nums">
                {formatNumber(tab.count)}
              </span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ACCESSIBILITY FEEDBACK INBOX */}
      {activeTab === 'accessibility' && (
        <div
          role="tabpanel"
          aria-labelledby={`${fid}-tab-accessibility`}
          className="space-y-5"
        >
          <AdminKpiGrid columns={4} ariaLabel="Accessibility feedback metrics">
            <AdminKpiCard
              label="Total Reports"
              value={formatNumber(feedbackRows.length)}
              hint="Submitted via /accessibility"
              icon={<Accessibility className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="teal"
              loading={loading}
            />
            <AdminKpiCard
              label="New Submissions"
              value={formatNumber(feedbackStats.newCount)}
              hint="Awaiting initial triage"
              icon={<Clock className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="amber"
              loading={loading}
            />
            <AdminKpiCard
              label="In Review"
              value={formatNumber(feedbackStats.reviewingCount)}
              hint="Under remediation"
              icon={<ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="sky"
              loading={loading}
            />
            <AdminKpiCard
              label="Resolved"
              value={formatNumber(feedbackStats.resolvedCount)}
              hint={`${formatNumber(feedbackStats.dismissedCount)} dismissed`}
              icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="emerald"
              loading={loading}
            />
          </AdminKpiGrid>

          <AdminSectionCard
            title="Accessibility Feedback Inbox"
            description="Review WCAG 2.2 AA barrier reports submitted by public visitors, record remediation notes, and update resolution status."
            icon={<Accessibility className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
          >
            <AdminDataTable
              caption="Accessibility Feedback Submissions"
              data={feedbackRows}
              columns={feedbackColumns}
              getRowId={(r) => r.id}
              loading={loading}
              searchPlaceholder="Search page URL, issue description, assistive tech, contact…"
              searchAccessor={(r) =>
                `${r.page_url} ${r.message} ${r.assistive_tech ?? ''} ${r.contact ?? ''} ${r.resolution_notes ?? ''}`
              }
              filters={[
                {
                  key: 'status',
                  label: 'Status',
                  options: [
                    { value: 'new', label: 'New' },
                    { value: 'in_progress', label: 'Reviewing' },
                    { value: 'resolved', label: 'Resolved' },
                    { value: 'archived', label: 'Dismissed' },
                  ],
                  predicate: (r, v) => r.status === v,
                },
              ]}
              dateAccessor={(r) => r.created_at}
              dateFilterLabel="Submitted"
              defaultSortKey="created_at"
              defaultSortDir="desc"
              csvFilename="tsl-accessibility-feedback.csv"
              bulkActions={feedbackBulkActions}
              emptyTitle="No accessibility feedback reports"
              emptyDescription="Reports submitted through the public Accessibility Statement form will appear here for triage."
            />
          </AdminSectionCard>
        </div>
      )}

      {/* TAB 2: ACT 843 COOKIE CONSENT LEDGER */}
      {activeTab === 'consents' && (
        <div role="tabpanel" aria-labelledby={`${fid}-tab-consents`} className="space-y-5">
          <AdminKpiGrid columns={4} ariaLabel="Act 843 cookie consent metrics">
            <AdminKpiCard
              label="Total Consent Records"
              value={formatNumber(consentStats.total)}
              hint="Auditable append-only ledger"
              icon={<Cookie className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="teal"
              loading={loading}
            />
            <AdminKpiCard
              label="Analytics Opt-In"
              value={formatNumber(consentStats.analyticsCount)}
              hint={`${formatPercent(consentStats.analyticsCount, consentStats.total)} of records`}
              icon={<ShieldCheck className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="emerald"
              loading={loading}
            />
            <AdminKpiCard
              label="Marketing Opt-In"
              value={formatNumber(consentStats.marketingCount)}
              hint={`${formatPercent(consentStats.marketingCount, consentStats.total)} of records`}
              icon={<CheckCircle2 className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="sky"
              loading={loading}
            />
            <AdminKpiCard
              label="Necessary Only"
              value={formatNumber(consentStats.necessaryOnlyCount)}
              hint={`${formatPercent(consentStats.necessaryOnlyCount, consentStats.total)} declined optional`}
              icon={<Archive className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
              tone="slate"
              loading={loading}
            />
          </AdminKpiGrid>

          <AdminSectionCard
            title="Act 843 Cookie Consent Ledger"
            description="Read-only statutory record of visitor consent choices under the Ghana Data Protection Act, 2012 (Act 843). Records are pseudonymous and append-only."
            icon={<Cookie className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            actions={
              <button
                type="button"
                disabled={consentRows.length === 0}
                onClick={() => void handleExportConsentComplianceCsv()}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Download className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Export Compliance CSV
              </button>
            }
          >
            <AdminDataTable
              caption="Act 843 Cookie Consent Audit Ledger"
              data={consentRows}
              columns={consentColumns}
              getRowId={(r) => r.id}
              loading={loading}
              enableSelection={false}
              searchPlaceholder="Search anonymous consent ID, policy version, user-agent hash…"
              searchAccessor={(r) =>
                `${r.anonymous_id} ${r.policy_version} ${r.user_agent_hash ?? ''}`
              }
              filters={[
                ...(consentStats.policyVersions.length > 0
                  ? [
                      {
                        key: 'version',
                        label: 'Policy Version',
                        options: consentStats.policyVersions.map((v) => ({
                          value: v,
                          label: `v${v}`,
                        })),
                        predicate: (r: ConsentRow, v: string) => r.policy_version === v,
                      },
                    ]
                  : []),
                {
                  key: 'analytics',
                  label: 'Analytics',
                  options: [
                    { value: 'on', label: 'Opted In' },
                    { value: 'off', label: 'Opted Out' },
                  ],
                  predicate: (r, v) => {
                    const cats = parseConsentCategories(r.categories);
                    return v === 'on' ? cats.analytics : !cats.analytics;
                  },
                },
                {
                  key: 'marketing',
                  label: 'Marketing',
                  options: [
                    { value: 'on', label: 'Opted In' },
                    { value: 'off', label: 'Opted Out' },
                  ],
                  predicate: (r, v) => {
                    const cats = parseConsentCategories(r.categories);
                    return v === 'on' ? cats.marketing : !cats.marketing;
                  },
                },
              ]}
              dateAccessor={(r) => r.created_at}
              dateFilterLabel="Recorded"
              defaultSortKey="created_at"
              defaultSortDir="desc"
              csvFilename="tsl-act843-cookie-consents.csv"
              emptyTitle="No cookie consent records recorded yet"
              emptyDescription="Visitor consent choices submitted from the public cookie preference dialog will appear here."
            />
          </AdminSectionCard>
        </div>
      )}

      {/* ACCESSIBILITY FEEDBACK TRIAGE DIALOG */}
      <AdminDialog
        open={Boolean(selectedFeedback)}
        onClose={() => setSelectedFeedback(null)}
        title="Accessibility Feedback Triage"
        description={selectedFeedback ? `Reported on ${formatDate(selectedFeedback.created_at, true)}` : undefined}
        size="md"
        footer={
          <>
            {canDeleteFeedback && selectedFeedback && (
              <button
                type="button"
                onClick={() => setDeleteTarget(selectedFeedback)}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-sm font-semibold text-red-700 bg-white border border-red-200 rounded-lg hover:bg-red-50 transition-colors mr-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                Delete Report
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedFeedback(null)}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
            >
              Close
            </button>
            {canManageAccessibility && (
              <button
                type="button"
                disabled={savingTriage}
                onClick={() => void handleSaveTriage()}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                {savingTriage ? 'Saving…' : 'Save Triage'}
              </button>
            )}
          </>
        }
      >
        {selectedFeedback && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="sm:col-span-2">
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Reported Page URL
                </p>
                {isSafeHref(selectedFeedback.page_url) ? (
                  <a
                    href={selectedFeedback.page_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#0C6460] hover:underline break-all mt-0.5"
                  >
                    <span>{selectedFeedback.page_url}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  </a>
                ) : (
                  <p className="font-mono text-xs font-semibold text-slate-900 break-all mt-0.5">
                    {selectedFeedback.page_url}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Assistive Technology
                </p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {selectedFeedback.assistive_tech || 'Not specified'}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">
                  Reporter Contact
                </p>
                {isEmailAddress(selectedFeedback.contact) ? (
                  <a
                    href={`mailto:${encodeURIComponent(selectedFeedback.contact!.trim())}?subject=${encodeURIComponent(`Re: Accessibility Feedback (${selectedFeedback.page_url})`)}`}
                    className="inline-flex items-center gap-1.5 font-medium text-[#0C6460] hover:underline break-all mt-0.5"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>{selectedFeedback.contact}</span>
                  </a>
                ) : (
                  <p className="font-medium text-slate-900 mt-0.5">
                    {selectedFeedback.contact || 'Anonymous submission'}
                  </p>
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                Reported Accessibility Barrier
              </p>
              <p className="whitespace-pre-wrap text-slate-800 bg-white p-4 border border-slate-200 rounded-xl leading-relaxed">
                {selectedFeedback.message}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              <div>
                <label
                  htmlFor={`${fid}-triage-status`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Triage Status
                </label>
                <select
                  id={`${fid}-triage-status`}
                  disabled={!canManageAccessibility}
                  value={triageStatus}
                  onChange={(e) => setTriageStatus(e.target.value as AccessibilityFeedbackStatus)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="new">New</option>
                  <option value="in_progress">Reviewing</option>
                  <option value="resolved">Resolved</option>
                  <option value="archived">Dismissed</option>
                </select>
              </div>
              <div>
                <label
                  htmlFor={`${fid}-triage-assign`}
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Assigned Owner
                </label>
                <select
                  id={`${fid}-triage-assign`}
                  disabled={!canManageAccessibility}
                  value={triageAssignedTo}
                  onChange={(e) => setTriageAssignedTo(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                >
                  <option value="">Unassigned</option>
                  {staff.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.full_name} ({member.role.replace(/_/g, ' ')})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor={`${fid}-triage-notes`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Resolution &amp; Remediation Notes
              </label>
              <textarea
                id={`${fid}-triage-notes`}
                rows={4}
                disabled={!canManageAccessibility}
                value={triageNotes}
                onChange={(e) => setTriageNotes(e.target.value)}
                placeholder="Document root cause, WCAG criterion addressed, and fix verification…"
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              />
            </div>
          </div>
        )}
      </AdminDialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteFeedback}
        busy={deleting}
        title="Delete Accessibility Feedback Report"
        message={`Permanently delete the accessibility feedback submission for “${deleteTarget?.page_url ?? ''}”? This action cannot be undone.`}
        confirmLabel="Delete Report"
      />

      <ConfirmDialog
        open={Boolean(bulkDeleteState)}
        onClose={() => setBulkDeleteState(null)}
        onConfirm={handleBulkDeleteFeedback}
        busy={deleting}
        title="Delete Selected Accessibility Reports"
        message={`Permanently delete ${bulkDeleteState?.rows.length ?? 0} selected accessibility feedback report(s)? This action cannot be undone.`}
        confirmLabel="Delete Selected"
      />
    </div>
  );
}
