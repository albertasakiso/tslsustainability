import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Loader2,
  Plus,
  Power,
  QrCode,
  RefreshCw,
  Save,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import { AdminDialog } from './AdminDialog';
import { AdminStatusPill, type AdminTone } from './AdminPrimitives';
import {
  callAdminApi,
  formatDate,
  formatNumber,
  fromLocalDateTimeInput,
  slugify,
  toLocalDateTimeInput,
} from './adminUtils';
import {
  buildShortQrUrl,
  evaluateQrLinkStatus,
  formatExpiryCountdown,
  isValidShortCode,
  sanitizeCustomShortCode,
  type QrLinkComputedStatus,
  type QrLinkEventTarget,
  type QrLinkProgramTarget,
  type QrLinkTargetSummary,
  type QrLinkTargetType,
  type RegistrationQrLinkRecord,
} from '../../lib/qrLinks';
import {
  downloadQrBrandedCardPng,
  downloadQrCleanPng,
  generateQrPreviewDataUrl,
  type QrColorPreset,
  type QrFlyerExportConfig,
} from '../../lib/qrFlyerExport';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';

export interface RegistrationQrFlyerTarget {
  targetType: QrLinkTargetType;
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  registrationDeadline?: string | null;
  locationName?: string | null;
  deliveryMode?: string | null;
  status?: string | null;
  isPublished?: boolean | null;
}

export interface RegistrationQrFlyerModalProps {
  open: boolean;
  onClose: () => void;
  target: RegistrationQrFlyerTarget | null;
  orgName?: string;
  orgLogoUrl?: string | null;
  canManage?: boolean;
}

type HydratedQrLink = RegistrationQrLinkRecord & {
  short_url?: string;
};

type QrLinkMutationResponse = {
  ok?: boolean;
  created?: boolean;
  link?: HydratedQrLink;
  error?: string;
};

type QrLinkListResponse = {
  ok?: boolean;
  links?: HydratedQrLink[];
  error?: string;
};

const COLOR_PRESETS: {
  key: QrColorPreset;
  label: string;
  hex: string;
  swatchClass: string;
}[] = [
  {
    key: 'forest',
    label: 'TSL Deep Forest',
    hex: '#022C22',
    swatchClass: 'bg-[#022C22]',
  },
  {
    key: 'black',
    label: 'Pure Print Black',
    hex: '#000000',
    swatchClass: 'bg-black',
  },
  {
    key: 'teal',
    label: 'TSL Teal',
    hex: '#0C6460',
    swatchClass: 'bg-[#0C6460]',
  },
];

function getStatusPillMeta(status: QrLinkComputedStatus): { label: string; tone: AdminTone } {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'emerald' };
    case 'expired':
      return { label: 'Expired', tone: 'amber' };
    case 'revoked':
      return { label: 'Deactivated', tone: 'rose' };
    case 'closed':
      return { label: 'Closed', tone: 'slate' };
    case 'unpublished':
      return { label: 'Unpublished', tone: 'slate' };
    default:
      return { label: 'Active', tone: 'emerald' };
  }
}

function buildTargetSummary(target: RegistrationQrFlyerTarget): QrLinkTargetSummary {
  if (target.targetType === 'event') {
    const ev: QrLinkEventTarget = {
      id: target.id,
      slug: target.slug,
      title: target.title,
      status: target.status ?? 'registration_open',
      start_date: target.startDate ?? null,
      end_date: target.endDate ?? null,
      registration_deadline: target.registrationDeadline ?? null,
    };
    return ev;
  }
  const prog: QrLinkProgramTarget = {
    id: target.id,
    slug: target.slug,
    title: target.title,
    is_published: target.isPublished !== false,
  };
  return prog;
}

function formatDateLine(target: RegistrationQrFlyerTarget): string | null {
  if (target.targetType !== 'event') {
    if (target.deliveryMode) {
      return `${target.deliveryMode.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())} Programme`;
    }
    return 'TSL Academy Executive Programme';
  }
  if (!target.startDate) return null;
  const startLabel = formatDate(target.startDate);
  if (!target.endDate) return startLabel;
  const endLabel = formatDate(target.endDate);
  return startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`;
}

function formatLocationLine(target: RegistrationQrFlyerTarget): string | null {
  const parts: string[] = [];
  if (target.locationName?.trim()) parts.push(target.locationName.trim());
  if (target.deliveryMode?.trim()) {
    const modeLabel = target.deliveryMode
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    if (!parts.some((p) => p.toLowerCase().includes(modeLabel.toLowerCase()))) {
      parts.push(modeLabel);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function formatCardExpiryNote(iso: string | null, status: QrLinkComputedStatus): string {
  if (status === 'revoked') return 'Link currently deactivated';
  if (status === 'closed') return 'Event registration closed';
  if (status === 'unpublished') return 'Programme currently unpublished';
  if (!iso) return 'Open Enrolment · No fixed expiry';
  const formatted = formatDate(iso);
  if (status === 'expired') return `Expired on ${formatted}`;
  return `Valid until ${formatted}`;
}

export function RegistrationQrFlyerModal({
  open,
  onClose,
  target,
  orgName = 'TSL Sustainability & TSL Academy',
  orgLogoUrl,
  canManage = true,
}: RegistrationQrFlyerModalProps) {
  const fid = useId();

  // API & campaign list state
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [links, setLinks] = useState<HydratedQrLink[]>([]);
  const [activeLinkId, setActiveLinkId] = useState<string | null>(null);

  // Editable form state synced to the selected link
  const [labelDraft, setLabelDraft] = useState('Primary Registration Flyer QR');
  const [shortCodeDraft, setShortCodeDraft] = useState('');
  const [autoExpireDraft, setAutoExpireDraft] = useState(true);
  const [expiresAtDraft, setExpiresAtDraft] = useState('');
  const [utmCampaignDraft, setUtmCampaignDraft] = useState('');

  // Action feedback & inline confirmations
  const [saving, setSaving] = useState(false);
  const [creatingAdditional, setCreatingAdditional] = useState(false);
  const [togglingRevoke, setTogglingRevoke] = useState(false);
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const [actionNotice, setActionNotice] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Print Design Options
  const [colorPreset, setColorPreset] = useState<QrColorPreset>('forest');
  const [includeCenterLogo, setIncludeCenterLogo] = useState(true);
  const [ctaLabel, setCtaLabel] = useState('SCAN TO REGISTER');
  const [previewBackdrop, setPreviewBackdrop] = useState<'white' | 'transparent'>('white');
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [renderingPreview, setRenderingPreview] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<
    'transparent' | 'white' | 'card' | null
  >(null);

  const activeLink = useMemo(
    () => links.find((item) => item.id === activeLinkId) ?? links[0] ?? null,
    [links, activeLinkId]
  );

  const hydrateDraftFromLink = useCallback((link: HydratedQrLink | null) => {
    if (!link) return;
    setLabelDraft(link.label || 'Primary Registration Flyer QR');
    setShortCodeDraft(link.short_code || '');
    setAutoExpireDraft(link.auto_expire_with_event !== false);
    setExpiresAtDraft(toLocalDateTimeInput(link.expires_at));
    setUtmCampaignDraft(link.utm_campaign ?? '');
    setConfirmDeactivate(false);
  }, []);

  // Reset CTA & load canonical link(s) whenever modal opens for a target
  const loadTargetLinks = useCallback(async () => {
    if (!open || !target) return;
    setLoading(true);
    setLoadError(null);
    setActionNotice(null);
    setConfirmDeactivate(false);
    setCtaLabel(target.targetType === 'academy_program' ? 'SCAN TO ENROL' : 'SCAN TO REGISTER');

    const targetPayload =
      target.targetType === 'event'
        ? { target_type: 'event', event_id: target.id }
        : { target_type: 'academy_program', program_id: target.id };

    try {
      let primaryLink: HydratedQrLink | null = null;
      if (canManage) {
        const res = await callAdminApi<QrLinkMutationResponse>('/api/qr-links', {
          action: 'get_or_create',
          ...targetPayload,
        });
        if (!res.ok) {
          setLoadError(res.error || 'Unable to load or create registration QR link.');
          setLinks([]);
          setActiveLinkId(null);
          return;
        }
        primaryLink = res.data?.link ?? null;
      }

      const listRes = await callAdminApi<QrLinkListResponse>('/api/qr-links', {
        action: 'list_for_target',
        ...targetPayload,
      });

      const fetchedList = Array.isArray(listRes.data?.links) ? listRes.data.links : [];
      let combined = fetchedList;
      if (primaryLink && !combined.some((item) => item.id === primaryLink!.id)) {
        combined = [primaryLink, ...combined];
      }

      if (combined.length === 0 && !canManage && !listRes.ok) {
        setLoadError(listRes.error || 'Unable to load registration QR links.');
      }

      setLinks(combined);
      const selected = primaryLink ?? combined[0] ?? null;
      setActiveLinkId(selected?.id ?? null);
      hydrateDraftFromLink(selected);
    } finally {
      setLoading(false);
    }
  }, [open, target, canManage, hydrateDraftFromLink]);

  useEffect(() => {
    if (open && target) {
      void loadTargetLinks();
    } else if (!open) {
      setActionNotice(null);
      setLoadError(null);
      setConfirmDeactivate(false);
    }
  }, [open, target, loadTargetLinks]);

  const targetSummary = useMemo(
    () => (target ? buildTargetSummary(target) : null),
    [target]
  );

  // Live preview evaluation reflecting both saved state and current expiry draft edits
  const liveEvaluation = useMemo(() => {
    if (!activeLink || !target) return null;
    const draftExpiresIso = fromLocalDateTimeInput(expiresAtDraft);
    return evaluateQrLinkStatus(
      {
        target_type: target.targetType,
        auto_expire_with_event: target.targetType === 'event' ? autoExpireDraft : false,
        expires_at: draftExpiresIso,
        is_revoked: activeLink.is_revoked,
        revoked_at: activeLink.revoked_at,
      },
      targetSummary
    );
  }, [activeLink, target, expiresAtDraft, autoExpireDraft, targetSummary]);

  const savedEvaluation = useMemo(() => {
    if (!activeLink || !target) return null;
    return activeLink.evaluation ?? evaluateQrLinkStatus(activeLink, targetSummary);
  }, [activeLink, target, targetSummary]);

  const siteOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://www.tslsustainability.com';

  const activeShortUrl = useMemo(() => {
    if (!activeLink) return '';
    return buildShortQrUrl(activeLink.short_code, siteOrigin);
  }, [activeLink, siteOrigin]);

  const displayShortUrl = useMemo(() => {
    if (!activeShortUrl) return '';
    return activeShortUrl.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
  }, [activeShortUrl]);

  // Render live crisp QR preview whenever link URL or print styling changes
  useEffect(() => {
    if (!open || !activeShortUrl) {
      setPreviewDataUrl('');
      return;
    }
    let cancelled = false;
    setRenderingPreview(true);
    generateQrPreviewDataUrl({
      url: activeShortUrl,
      orgLogoUrl: orgLogoUrl || TSL_DEFAULT_LOGO_URL,
      includeCenterLogo,
      colorPreset,
      transparent: previewBackdrop === 'transparent',
      sizePx: 560,
    })
      .then((dataUrl) => {
        if (!cancelled) setPreviewDataUrl(dataUrl);
      })
      .catch(() => {
        if (!cancelled) setPreviewDataUrl('');
      })
      .finally(() => {
        if (!cancelled) setRenderingPreview(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, activeShortUrl, orgLogoUrl, includeCenterLogo, colorPreset, previewBackdrop]);

  const sanitizedDraftCode = sanitizeCustomShortCode(shortCodeDraft);
  const draftCodeInvalid =
    shortCodeDraft.trim().length > 0 && !isValidShortCode(sanitizedDraftCode);

  const handleSelectCampaignLink = (link: HydratedQrLink) => {
    setActiveLinkId(link.id);
    hydrateDraftFromLink(link);
    setActionNotice(null);
  };

  const handleCopyShortUrl = async () => {
    if (!activeShortUrl) return;
    try {
      await navigator.clipboard.writeText(activeShortUrl);
      setCopiedLink(true);
      setActionNotice({ tone: 'success', text: `Copied ${activeShortUrl} to clipboard.` });
      window.setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      setActionNotice({
        tone: 'error',
        text: 'Unable to access clipboard. Copy the short link directly.',
      });
    }
  };

  const handleSaveSettings = async () => {
    if (!activeLink || !target || !canManage) return;
    const cleanCode = sanitizeCustomShortCode(shortCodeDraft);
    if (!isValidShortCode(cleanCode)) {
      setActionNotice({
        tone: 'error',
        text: 'Short code must be 4 to 32 characters using letters, numbers, hyphens, or underscores.',
      });
      return;
    }

    setSaving(true);
    setActionNotice(null);
    try {
      const res = await callAdminApi<QrLinkMutationResponse>('/api/qr-links', {
        action: 'update',
        id: activeLink.id,
        label: labelDraft.trim() || 'Primary Registration Flyer QR',
        short_code: cleanCode,
        auto_expire_with_event: target.targetType === 'event' ? autoExpireDraft : false,
        expires_at: fromLocalDateTimeInput(expiresAtDraft),
        utm_campaign: utmCampaignDraft.trim() || null,
      });

      if (!res.ok || !res.data?.link) {
        setActionNotice({
          tone: 'error',
          text: res.error || 'Unable to save registration QR link settings.',
        });
        return;
      }

      const updated = res.data.link;
      setLinks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      hydrateDraftFromLink(updated);
      setActionNotice({
        tone: 'success',
        text: 'QR link settings and expiry rules saved live.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRevoked = async (nextRevoked: boolean) => {
    if (!activeLink || !canManage) return;
    setTogglingRevoke(true);
    setActionNotice(null);
    try {
      const res = await callAdminApi<QrLinkMutationResponse>('/api/qr-links', {
        action: 'update',
        id: activeLink.id,
        is_revoked: nextRevoked,
      });
      if (!res.ok || !res.data?.link) {
        setActionNotice({
          tone: 'error',
          text: res.error || 'Unable to update QR link activation state.',
        });
        return;
      }
      const updated = res.data.link;
      setLinks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      hydrateDraftFromLink(updated);
      setConfirmDeactivate(false);
      setActionNotice({
        tone: nextRevoked ? 'info' : 'success',
        text: nextRevoked
          ? 'QR link deactivated. Phone scanners will see a closed notice with upcoming TSL programmes.'
          : 'QR link reactivated and accepting live registrations.',
      });
    } finally {
      setTogglingRevoke(false);
    }
  };

  const handleCreateAdditionalQr = async () => {
    if (!target || !canManage) return;
    setCreatingAdditional(true);
    setActionNotice(null);
    const nextIdx = links.length + 1;
    const defaultLabel =
      nextIdx === 2
        ? 'Social / LinkedIn Poster QR'
        : `Campaign Flyer QR #${nextIdx}`;
    try {
      const res = await callAdminApi<QrLinkMutationResponse>('/api/qr-links', {
        action: 'get_or_create',
        target_type: target.targetType,
        ...(target.targetType === 'event'
          ? { event_id: target.id }
          : { program_id: target.id }),
        label: defaultLabel,
        auto_expire_with_event: target.targetType === 'event',
        utm_campaign: `${slugify(target.slug || target.title).slice(0, 40)}-c${nextIdx}`,
        force_create_new: true,
      });
      if (!res.ok || !res.data?.link) {
        setActionNotice({
          tone: 'error',
          text: res.error || 'Unable to generate an additional campaign QR link.',
        });
        return;
      }
      const created = res.data.link;
      setLinks((prev) => [...prev, created]);
      setActiveLinkId(created.id);
      hydrateDraftFromLink(created);
      setActionNotice({
        tone: 'success',
        text: `Created tracked campaign QR "${created.label}" (${created.short_code}).`,
      });
    } finally {
      setCreatingAdditional(false);
    }
  };

  const buildExportConfig = (): QrFlyerExportConfig | null => {
    if (!target || !activeLink || !activeShortUrl) return null;
    const effEval = liveEvaluation ?? savedEvaluation;
    return {
      url: activeShortUrl,
      title: target.title,
      subtitle: target.subtitle ?? null,
      dateLine: formatDateLine(target),
      locationLine: formatLocationLine(target),
      ctaLabel:
        ctaLabel.trim() ||
        (target.targetType === 'academy_program' ? 'SCAN TO ENROL' : 'SCAN TO REGISTER'),
      expiryNote: effEval
        ? formatCardExpiryNote(effEval.effectiveExpiresAt, effEval.status)
        : null,
      shortUrlDisplay: displayShortUrl,
      orgName,
      orgLogoUrl: orgLogoUrl || TSL_DEFAULT_LOGO_URL,
      includeCenterLogo,
      colorPreset,
      filenameBase: slugify(`${target.slug || target.title}-${activeLink.short_code}`),
    };
  };

  const handleDownload = async (variant: 'transparent' | 'white' | 'card') => {
    const cfg = buildExportConfig();
    if (!cfg) return;
    setDownloadingKey(variant);
    setActionNotice(null);
    try {
      const result =
        variant === 'card'
          ? await downloadQrBrandedCardPng(cfg)
          : await downloadQrCleanPng(cfg, {
              transparent: variant === 'transparent',
              sizePx: 1200,
            });
      setActionNotice({
        tone: 'success',
        text: `Downloaded ${result.filename} (${formatNumber(result.width)}×${formatNumber(result.height)} px · ${result.dpi} DPI).`,
      });
    } catch (err) {
      setActionNotice({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to generate 300 DPI PNG export.',
      });
    } finally {
      setDownloadingKey(null);
    }
  };

  const currentStatus = (liveEvaluation ?? savedEvaluation)?.status ?? 'active';
  const statusPill = getStatusPillMeta(currentStatus);
  const effectiveExpiryIso = (liveEvaluation ?? savedEvaluation)?.effectiveExpiresAt ?? null;

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      title={target ? `Flyer QR Studio — ${target.title}` : 'Flyer QR Studio'}
      description={
        target
          ? target.targetType === 'event'
            ? 'Generate an auto-expiring short registration QR code and export 300 DPI print-ready PNG assets for event flyers, brochures, and posters.'
            : 'Generate a tracked enrolment QR code and export 300 DPI print-ready PNG assets for TSL Academy programme flyers and brochures.'
          : undefined
      }
      size="xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-3 w-full">
          <p className="text-xs text-slate-600">
            All PNG downloads embed 300 DPI print metadata and High 30% error correction.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            Close Studio
          </button>
        </div>
      }
    >
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-600">
          <Loader2
            className="w-7 h-7 text-[#0C6460] motion-safe:animate-spin"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <p className="text-sm font-medium">Preparing registration QR link and print preview…</p>
        </div>
      ) : loadError ? (
        <div className="p-5 rounded-xl border border-red-200 bg-red-50 text-red-950 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="w-5 h-5 text-red-700 shrink-0 mt-0.5"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="text-sm font-bold">Unable to load Flyer QR Link</p>
              <p className="text-xs text-red-900 mt-0.5 leading-relaxed">{loadError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadTargetLinks()}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
          >
            <RefreshCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            Retry Loading QR Link
          </button>
        </div>
      ) : !activeLink || !target ? (
        <div className="p-5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-sm">
          No registration QR link has been created for this item yet. Ask a team member with manage
          permissions to generate the canonical flyer QR link.
        </div>
      ) : (
        <div className="space-y-5">
          {/* Action Notice Banner */}
          {actionNotice && (
            <div
              role={actionNotice.tone === 'error' ? 'alert' : 'status'}
              className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
                actionNotice.tone === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : actionNotice.tone === 'error'
                    ? 'bg-red-50 border-red-200 text-red-950'
                    : 'bg-amber-50 border-amber-200 text-amber-950'
              }`}
            >
              <span className="flex items-center gap-2 font-medium min-w-0 break-words">
                {actionNotice.tone === 'success' ? (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-700 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="w-4 h-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                )}
                <span>{actionNotice.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setActionNotice(null)}
                aria-label="Dismiss notification"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -my-2 -mr-2 rounded-lg hover:bg-black/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Multi-Link Campaign Selector Strip */}
          {links.length > 1 && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                  Tracked Campaign QR Links ({formatNumber(links.length)})
                </span>
                <span className="text-[11px] text-slate-600">
                  Switch between print, social, or partner campaign QR codes
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {links.map((item) => {
                  const selected = item.id === activeLink.id;
                  const ev = item.evaluation ?? evaluateQrLinkStatus(item, targetSummary);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectCampaignLink(item)}
                      className={`inline-flex items-center gap-2 min-h-[44px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        selected
                          ? 'bg-[#EFFDFC] border-[#0C6460] text-[#024526] ring-1 ring-[#0C6460]/30'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          ev.isActive ? 'bg-emerald-600' : 'bg-amber-600'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate max-w-[160px]">{item.label}</span>
                      <code className="font-mono text-[11px] opacity-80" translate="no">
                        {item.short_code}
                      </code>
                      <span className="text-[11px] opacity-75 tabular-nums">
                        ({formatNumber(item.scan_count)})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Main 2-Pane Responsive Layout (strict min-w-0 to prevent grid blowouts) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT PANE: Configuration & Lifecycle Controls */}
            <div className="lg:col-span-7 min-w-0 space-y-5">
              {/* Live Telemetry & Expiry Status Header */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/80 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <AdminStatusPill label={statusPill.label} tone={statusPill.tone} dot />
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                      <Clock className="w-3.5 h-3.5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                      {formatExpiryCountdown(effectiveExpiryIso)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700 tabular-nums">
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                      <BarChart3
                        className="w-3.5 h-3.5 text-[#0C6460]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {formatNumber(activeLink.scan_count)} scan{activeLink.scan_count === 1 ? '' : 's'}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span>
                      Last scan:{' '}
                      <strong className="font-medium text-slate-800">
                        {activeLink.last_scanned_at
                          ? formatDate(activeLink.last_scanned_at, true)
                          : 'Not scanned yet'}
                      </strong>
                    </span>
                  </div>
                </div>

                {liveEvaluation && !liveEvaluation.isActive && (
                  <p className="text-xs text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
                    <strong>Scanner behaviour:</strong> {liveEvaluation.reason} Anyone scanning this
                    printed flyer will see a calm closed notice plus upcoming open TSL events and
                    academy programmes.
                  </p>
                )}

                {/* Canonical Short URL Bar */}
                <div className="space-y-1.5 pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Short Scan Landing URL
                  </p>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <code
                      className="min-w-0 flex-1 px-3 py-2.5 text-xs font-mono bg-white border border-slate-300 rounded-lg text-[#0C6460] truncate"
                      title={activeShortUrl}
                      translate="no"
                    >
                      {activeShortUrl}
                    </code>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCopyShortUrl()}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        {copiedLink ? (
                          <Check
                            className="w-4 h-4 text-emerald-700"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Copy className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        {copiedLink ? 'Copied' : 'Copy Link'}
                      </button>
                      <a
                        href={activeShortUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <ExternalLink className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        Test Scan Landing
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {/* Expiry & Campaign Controls */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    Expiry &amp; Campaign Lifecycle Controls
                  </h3>
                  {!canManage && <AdminStatusPill label="Read-Only" tone="slate" />}
                </div>

                {target.targetType === 'event' && (
                  <label className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canManage}
                      checked={autoExpireDraft}
                      onChange={(e) => setAutoExpireDraft(e.target.checked)}
                      className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-900 block">
                        Auto-Expire When Event Ends / Closes
                      </span>
                      <span className="text-[11px] text-slate-600 leading-relaxed block mt-0.5">
                        Automatically expires this QR link once the event’s registration deadline or
                        end date passes, or if the event is completed or cancelled.
                      </span>
                    </div>
                  </label>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`${fid}-custom-expiry`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Custom Expiry Date &amp; Time (Optional Override)
                    </label>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <input
                        id={`${fid}-custom-expiry`}
                        type="datetime-local"
                        disabled={!canManage}
                        value={expiresAtDraft}
                        onChange={(e) => setExpiresAtDraft(e.target.value)}
                        className="min-w-0 flex-1 min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      />
                      {canManage && expiresAtDraft && (
                        <button
                          type="button"
                          onClick={() => setExpiresAtDraft('')}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                        >
                          <X className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          Clear Custom Expiry
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">
                      {target.targetType === 'event'
                        ? 'Use for early-bird flyer cutoffs. If Auto-Expire is on, whichever deadline arrives first takes effect.'
                        : 'Set an intake closing date for this programme brochure, or leave blank for open enrolment.'}
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor={`${fid}-short-code`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Custom Short Code
                    </label>
                    <input
                      id={`${fid}-short-code`}
                      type="text"
                      spellCheck={false}
                      disabled={!canManage}
                      value={shortCodeDraft}
                      onChange={(e) => setShortCodeDraft(e.target.value.toUpperCase())}
                      onBlur={() => {
                        if (shortCodeDraft.trim()) {
                          setShortCodeDraft(sanitizeCustomShortCode(shortCodeDraft));
                        }
                      }}
                      placeholder="e.g. IFRS-DEC26"
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                    {draftCodeInvalid && (
                      <p className="text-[11px] text-red-700 mt-1">
                        Use 4–32 uppercase letters, digits, hyphens, or underscores.
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor={`${fid}-utm-campaign`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      UTM Campaign Tag (Optional)
                    </label>
                    <input
                      id={`${fid}-utm-campaign`}
                      type="text"
                      spellCheck={false}
                      disabled={!canManage}
                      value={utmCampaignDraft}
                      onChange={(e) => setUtmCampaignDraft(e.target.value)}
                      placeholder="e.g. accra-print-flyer-q4"
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`${fid}-campaign-label`}
                      className="block text-xs font-semibold text-slate-700 mb-1"
                    >
                      Campaign Label (Internal Reference)
                    </label>
                    <input
                      id={`${fid}-campaign-label`}
                      type="text"
                      disabled={!canManage}
                      value={labelDraft}
                      onChange={(e) => setLabelDraft(e.target.value)}
                      placeholder="Primary Registration Flyer QR"
                      className="w-full min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>
                </div>

                {/* Inline Deactivation Confirmation Bar (zero native confirm) */}
                {confirmDeactivate && canManage && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl border border-red-300 bg-red-50 text-red-950 space-y-2.5"
                  >
                    <p className="text-xs font-semibold leading-relaxed">
                      Deactivate <code className="font-mono" translate="no">{activeLink.short_code}</code>?
                      Anyone scanning flyers printed with this code will immediately be shown a
                      deactivated link notice and guided to upcoming open programmes. You can
                      reactivate it at any time.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={togglingRevoke}
                        onClick={() => void handleToggleRevoked(true)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                      >
                        {togglingRevoke ? (
                          <Loader2
                            className="w-3.5 h-3.5 motion-safe:animate-spin"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <Power className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                        )}
                        Confirm Deactivate Link
                      </button>
                      <button
                        type="button"
                        disabled={togglingRevoke}
                        onClick={() => setConfirmDeactivate(false)}
                        className="min-h-[44px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {canManage && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/80">
                    <button
                      type="button"
                      disabled={saving || draftCodeInvalid}
                      onClick={() => void handleSaveSettings()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      {saving ? (
                        <Loader2
                          className="w-4 h-4 motion-safe:animate-spin"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <Save className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      {saving ? 'Saving…' : 'Save Link Settings'}
                    </button>

                    {activeLink.is_revoked ? (
                      <button
                        type="button"
                        disabled={togglingRevoke}
                        onClick={() => void handleToggleRevoked(false)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-emerald-900 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                      >
                        <Power className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        Reactivate Link
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={togglingRevoke}
                        onClick={() => setConfirmDeactivate(true)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                      >
                        <Power className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                        Deactivate Link
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={creatingAdditional}
                      onClick={() => void handleCreateAdditionalQr()}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 text-xs font-semibold text-[#0C6460] bg-[#EFFDFC] border border-[#0C6460]/30 hover:bg-emerald-100/70 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    >
                      {creatingAdditional ? (
                        <Loader2
                          className="w-4 h-4 motion-safe:animate-spin"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <Plus className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      Generate Additional Campaign QR
                    </button>
                  </div>
                )}
              </div>

              {/* Print Design Options */}
              <div className="p-4 rounded-xl border border-slate-200 bg-white space-y-4">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Sparkles
                    className="w-4 h-4 text-[#0C6460]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  Print Design Options (300 DPI PNG)
                </h3>

                <fieldset className="space-y-2">
                  <legend className="text-xs font-semibold text-slate-700">
                    QR Module Color Theme
                  </legend>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {COLOR_PRESETS.map((preset) => {
                      const active = colorPreset === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setColorPreset(preset.key)}
                          className={`inline-flex items-center gap-2 min-h-[44px] px-3 py-2 rounded-lg border text-xs font-semibold text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                            active
                              ? 'bg-[#EFFDFC] border-[#0C6460] text-[#024526] ring-1 ring-[#0C6460]/30'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded-full shrink-0 border border-black/15 ${preset.swatchClass}`}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 truncate">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </fieldset>

                <label className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeCenterLogo}
                    onChange={(e) => setIncludeCenterLogo(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-[#0C6460] shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="text-xs font-semibold text-slate-900 block">
                      Center TSL Emblem Inside QR
                    </span>
                    <span className="text-[11px] text-slate-600 leading-relaxed block mt-0.5">
                      Embeds a white-ringed TSL crest within the High 30% error-correction budget so
                      every phone camera scans reliably.
                    </span>
                  </div>
                </label>

                <div>
                  <label
                    htmlFor={`${fid}-cta-label`}
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Flyer Card Call-to-Action Text
                  </label>
                  <div className="relative">
                    <Tag
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <input
                      id={`${fid}-cta-label`}
                      type="text"
                      maxLength={40}
                      value={ctaLabel}
                      onChange={(e) => setCtaLabel(e.target.value)}
                      placeholder={
                        target.targetType === 'academy_program'
                          ? 'SCAN TO ENROL'
                          : 'SCAN TO REGISTER'
                      }
                      className="w-full min-h-[44px] pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* RIGHT PANE: Live QR Preview & 3 Instant 300 DPI PNG Downloads */}
            <div className="lg:col-span-5 min-w-0 space-y-4">
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/90 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#024526] inline-flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    Live Print Preview
                  </span>
                  <div
                    role="group"
                    aria-label="Preview backdrop style"
                    className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={previewBackdrop === 'white'}
                      onClick={() => setPreviewBackdrop('white')}
                      className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        previewBackdrop === 'white'
                          ? 'bg-[#0C6460] text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      White Safe-Zone
                    </button>
                    <button
                      type="button"
                      aria-pressed={previewBackdrop === 'transparent'}
                      onClick={() => setPreviewBackdrop('transparent')}
                      className={`min-h-[36px] px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                        previewBackdrop === 'transparent'
                          ? 'bg-[#0C6460] text-white'
                          : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      Transparent Grid
                    </button>
                  </div>
                </div>

                {/* Centered Crisp QR Stage */}
                <div className="flex flex-col items-center text-center space-y-3">
                  <div
                    className={`p-3.5 rounded-2xl border-2 shadow-xs ${
                      previewBackdrop === 'transparent'
                        ? 'border-dashed border-[#0C6460]/60'
                        : 'bg-white border-[#0C6460]'
                    }`}
                    style={
                      previewBackdrop === 'transparent'
                        ? {
                            backgroundImage:
                              'linear-gradient(45deg, #e2e8f0 25%, transparent 25%), linear-gradient(-45deg, #e2e8f0 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #e2e8f0 75%), linear-gradient(-45deg, transparent 75%, #e2e8f0 75%)',
                            backgroundSize: '16px 16px',
                            backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
                            backgroundColor: '#f8fafc',
                          }
                        : undefined
                    }
                  >
                    {previewDataUrl ? (
                      <img
                        src={previewDataUrl}
                        alt={`Registration QR preview for ${target.title}`}
                        width={224}
                        height={224}
                        className="w-52 h-52 sm:w-56 sm:h-56 block object-contain"
                      />
                    ) : (
                      <div className="w-52 h-52 sm:w-56 sm:h-56 flex items-center justify-center">
                        <Loader2
                          className={`w-6 h-6 text-[#0C6460] ${renderingPreview ? 'motion-safe:animate-spin' : ''}`}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </div>
                    )}
                  </div>

                  <div className="space-y-1 max-w-full">
                    <div className="inline-flex items-center px-3 py-1 rounded-full bg-[#0C6460] text-white text-[11px] font-bold tracking-wide uppercase">
                      {ctaLabel.trim() ||
                        (target.targetType === 'academy_program'
                          ? 'SCAN TO ENROL'
                          : 'SCAN TO REGISTER')}
                    </div>
                    <p
                      className="text-xs font-mono font-semibold text-slate-800 break-all"
                      translate="no"
                    >
                      {displayShortUrl}
                    </p>
                    <p className="text-[11px] font-medium text-slate-600">
                      {formatCardExpiryNote(effectiveExpiryIso, currentStatus)}
                    </p>
                  </div>
                </div>

                {/* 3 Instant 300 DPI PNG Download Buttons */}
                <div className="space-y-2.5 pt-2 border-t border-slate-200">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    Export Print-Ready 300 DPI PNG Assets
                  </p>

                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() => void handleDownload('transparent')}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-xs font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-1"
                  >
                    {downloadingKey === 'transparent' ? (
                      <Loader2
                        className="w-4 h-4 shrink-0 motion-safe:animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <Download className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>Download Flyer QR PNG (Transparent · 300 DPI)</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() => void handleDownload('white')}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {downloadingKey === 'white' ? (
                      <Loader2
                        className="w-4 h-4 shrink-0 motion-safe:animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <QrCode className="w-4 h-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>Download Safe-Zone QR PNG (White · 300 DPI)</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() => void handleDownload('card')}
                    className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 text-xs font-semibold text-[#024526] bg-[#EFFDFC] border border-[#0C6460]/35 hover:bg-emerald-100/70 rounded-lg disabled:opacity-60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
                  >
                    {downloadingKey === 'card' ? (
                      <Loader2
                        className="w-4 h-4 shrink-0 motion-safe:animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    ) : (
                      <ImageIcon className="w-4 h-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>Download Shareable Flyer Card PNG (300 DPI)</span>
                  </button>

                  <p className="text-[11px] text-slate-600 leading-relaxed pt-0.5">
                    Use <strong>Transparent PNG</strong> (1200×1200 px) on colored flyer designs,{' '}
                    <strong>Safe-Zone White PNG</strong> (1200×1200 px) over photographs, or{' '}
                    <strong>Shareable Flyer Card</strong> (1200×1500 px) ready for WhatsApp,
                    LinkedIn, and print handouts.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AdminDialog>
  );
}
