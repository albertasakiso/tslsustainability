import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Briefcase,
  Calendar,
  ChevronLeft,
  ChevronRight,
  DatabaseBackup,
  ExternalLink,
  FileCode2,
  GraduationCap,
  Handshake,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  Menu,
  Monitor,
  Newspaper,
  QrCode,
  Rows3,
  Search,
  Settings,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import type { RealtimeChannel, Session } from '@supabase/supabase-js';
import { useCms } from '../../context/CmsContext';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import {
  AdminContext,
  AdminModuleActiveContext,
  INITIAL_ADMIN_PILE_COUNTS,
  type AdminDensity,
  type AdminNotificationCategory,
  type AdminNotificationItem,
  type AdminNotificationSeverity,
  type AdminPileCounts,
} from '../../components/admin/AdminContext';
import { AdminNotificationsPopover } from '../../components/admin/AdminNotificationsPopover';
import {
  AdminBackToTop,
  AdminCommandPalette,
  type CommandPaletteItem,
} from '../../components/admin/AdminPrimitives';
import { AdminToastList, type ToastMessage } from '../../components/admin/AdminToast';
import {
  isAdminRole,
  ROLE_BADGE_CLASSES,
  ROLE_LABELS,
  type AdminActor,
} from '../../components/admin/adminUtils';
import { AdminLogin } from './AdminLogin';
import { AdminForgotPassword } from './AdminForgotPassword';
import { AdminResetPassword } from './AdminResetPassword';

const DashboardOverview = lazy(() =>
  import('./modules/DashboardOverview').then((m) => ({ default: m.DashboardOverview }))
);
const CmsManager = lazy(() =>
  import('./modules/CmsManager').then((m) => ({ default: m.CmsManager }))
);
const ServicesManager = lazy(() =>
  import('./modules/ServicesManager').then((m) => ({ default: m.ServicesManager }))
);
const AcademyManager = lazy(() =>
  import('./modules/AcademyManager').then((m) => ({ default: m.AcademyManager }))
);
const EventsOperationsManager = lazy(() =>
  import('./modules/EventsOperationsManager').then((m) => ({
    default: m.EventsOperationsManager,
  }))
);
const AttendancePassManager = lazy(() =>
  import('./modules/AttendancePassManager').then((m) => ({
    default: m.AttendancePassManager,
  }))
);
const AttendanceKioskPage = lazy(() =>
  import('./modules/AttendanceKioskPage').then((m) => ({
    default: m.AttendanceKioskPage,
  }))
);
const CertificatesManager = lazy(() =>
  import('./modules/CertificatesManager').then((m) => ({ default: m.CertificatesManager }))
);
const MarketingCrmManager = lazy(() =>
  import('./modules/MarketingCrmManager').then((m) => ({ default: m.MarketingCrmManager }))
);
const NewsletterManager = lazy(() =>
  import('./modules/NewsletterManager').then((m) => ({ default: m.NewsletterManager }))
);
const AdCampaignsManager = lazy(() =>
  import('./modules/AdCampaignsManager').then((m) => ({ default: m.AdCampaignsManager }))
);
const ContentMediaManager = lazy(() =>
  import('./modules/ContentMediaManager').then((m) => ({ default: m.ContentMediaManager }))
);
const ComplianceManager = lazy(() =>
  import('./modules/ComplianceManager').then((m) => ({ default: m.ComplianceManager }))
);
const UsersManagementManager = lazy(() =>
  import('./modules/UsersManagementManager').then((m) => ({
    default: m.UsersManagementManager,
  }))
);
const MyAccountManager = lazy(() =>
  import('./modules/MyAccountManager').then((m) => ({ default: m.MyAccountManager }))
);
const SystemConfigManager = lazy(() =>
  import('./modules/SystemConfigManager').then((m) => ({ default: m.SystemConfigManager }))
);
const PartnersSponsorsManager = lazy(() =>
  import('./modules/PartnersSponsorsManager').then((m) => ({
    default: m.PartnersSponsorsManager,
  }))
);
const NotificationTemplatesManager = lazy(() =>
  import('./modules/NotificationTemplatesManager').then((m) => ({
    default: m.NotificationTemplatesManager,
  }))
);
const MonitoringFunnelsManager = lazy(() =>
  import('./modules/MonitoringFunnelsManager').then((m) => ({
    default: m.MonitoringFunnelsManager,
  }))
);
const BackupRestoreManager = lazy(() =>
  import('./modules/BackupRestoreManager').then((m) => ({ default: m.BackupRestoreManager }))
);
const FinanceManager = lazy(() =>
  import('./modules/FinanceManager').then((m) => ({ default: m.FinanceManager }))
);
const TeamFacultyManager = lazy(() =>
  import('./modules/TeamFacultyManager').then((m) => ({ default: m.TeamFacultyManager }))
);

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  permission?: string;
  anyPermissions?: string[];
  keywords?: string;
}

interface NavGroup {
  group: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    group: 'Overview',
    items: [
      {
        to: '/admin',
        label: 'Dashboard',
        icon: LayoutDashboard,
        end: true,
        keywords: 'kpi revenue overview calendar',
      },
    ],
  },
  {
    group: 'Real-Time CMS',
    items: [
      {
        to: '/admin/cms',
        label: 'Site & Page CMS',
        icon: Layers,
        permission: 'cms.view',
        anyPermissions: ['cms.view', 'cms.edit'],
        keywords: 'sections settings socials seo',
      },
      {
        to: '/admin/team',
        label: 'Team & Faculty',
        icon: UserCheck,
        permission: 'cms.view',
        anyPermissions: ['cms.view', 'cms.edit'],
        keywords: 'team leadership executives faculty signatories portraits about',
      },
    ],
  },
  {
    group: 'Services & Academy',
    items: [
      {
        to: '/admin/services',
        label: 'Advisory Services',
        icon: Briefcase,
        permission: 'services.manage',
        keywords: 'esg ifrs assurance ghg',
      },
      {
        to: '/admin/academy',
        label: 'TSL Academy',
        icon: GraduationCap,
        permission: 'academy.manage',
        keywords: 'courses training curriculum',
      },
    ],
  },
  {
    group: 'Events & Credentials',
    items: [
      {
        to: '/admin/events',
        label: 'Events, Calendar & Badges',
        icon: Calendar,
        permission: 'events.view',
        anyPermissions: ['events.view', 'events.manage', 'events.checkin'],
        keywords: 'registrations payments qr checkin lanyard ics',
      },
      {
        to: '/admin/attendance',
        label: 'Event Passes & Attendance',
        icon: QrCode,
        permission: 'events.view',
        anyPermissions: ['events.view', 'events.checkin', 'events.manage'],
        keywords: 'attendance pass qr scanner pin feature phone checkin kiosk lanyard badges register',
      },
      {
        to: '/admin/certificates',
        label: 'Certificates & Verify',
        icon: Award,
        permission: 'certificates.manage',
        keywords: 'pdf template bulk issue revoke',
      },
    ],
  },
  {
    group: 'Finance & Billing',
    items: [
      {
        to: '/admin/finance',
        label: 'Finance & Disputes',
        icon: Landmark,
        permission: 'finance.view',
        anyPermissions: ['finance.view', 'finance.manage'],
        keywords:
          'invoices installments payments credit notes refunds payment challenges disputes gra tax webhooks cfo',
      },
    ],
  },
  {
    group: 'Growth & Content',
    items: [
      {
        to: '/admin/marketing',
        label: 'Participant CRM & Campaigns',
        icon: Mail,
        permission: 'marketing.view',
        anyPermissions: ['marketing.view', 'marketing.manage'],
        keywords: 'contacts email sms newsletter',
      },
      {
        to: '/admin/newsletters',
        label: 'Newsletter Studio',
        icon: Newspaper,
        permission: 'marketing.view',
        anyPermissions: ['marketing.view', 'marketing.manage', 'cms.edit'],
        keywords: 'newsletter briefing digest subscribers pdf archive broadcast issues',
      },
      {
        to: '/admin/templates',
        label: 'Email & SMS Templates',
        icon: FileCode2,
        permission: 'marketing.view',
        anyPermissions: ['marketing.view', 'marketing.manage', 'settings.manage', 'events.manage'],
        keywords: 'email sms templates merge tags gsm7 html preview test send notifications',
      },
      {
        to: '/admin/partners',
        label: 'Partners & Sponsors',
        icon: Handshake,
        permission: 'cms.view',
        anyPermissions: ['cms.view', 'cms.edit', 'events.view', 'events.manage'],
        keywords: 'partners sponsors strategic platinum gold silver media logos tiers',
      },
      {
        to: '/admin/ads',
        label: 'Interactive Ads',
        icon: Megaphone,
        permission: 'ads.manage',
        keywords: 'banners spotlights announcements',
      },
      {
        to: '/admin/content',
        label: 'Media, Careers & Inquiries',
        icon: Newspaper,
        permission: 'media.manage',
        anyPermissions: ['media.manage', 'careers.manage', 'inquiries.manage'],
        keywords: 'news gallery albums jobs rfp',
      },
    ],
  },
  {
    group: 'Governance & Access',
    items: [
      {
        to: '/admin/compliance',
        label: 'Compliance & Accessibility',
        icon: Shield,
        permission: 'consent.view',
        keywords: 'act 843 cookies feedback wcag',
      },
      {
        to: '/admin/users',
        label: 'Users & RBAC',
        icon: Users,
        permission: 'users.view',
        anyPermissions: ['users.view', 'users.manage'],
        keywords: 'staff roles permissions invite password',
      },
      {
        to: '/admin/account',
        label: 'My Account & Security',
        icon: UserCog,
        keywords: 'profile password sessions',
      },
      {
        to: '/admin/analytics',
        label: 'SEO, Vitals & Monitoring',
        icon: BarChart3,
        permission: 'settings.view',
        anyPermissions: ['settings.view', 'settings.manage', 'marketing.view', 'marketing.manage'],
        keywords:
          'seo core web vitals lcp inp cls fcp ttfb funnels supabase storage db monitoring analytics ai mcp llms',
      },
      {
        to: '/admin/backups',
        label: 'Backup & Restore',
        icon: DatabaseBackup,
        permission: 'settings.manage',
        keywords: 'backup restore snapshot json sha256 disaster recovery export dry run',
      },
      {
        to: '/admin/system',
        label: 'System Configuration',
        icon: Settings,
        permission: 'settings.view',
        anyPermissions: ['settings.view', 'settings.manage', 'finance.manage'],
        keywords: 'paystack brevo smtp arkesel maintenance audit',
      },
    ],
  },
];

const ROUTE_TITLES: Record<string, string> = {
  '/admin': 'Operations Overview',
  '/admin/cms': 'Real-Time CMS',
  '/admin/team': 'Team & Faculty',
  '/admin/services': 'Advisory Services',
  '/admin/academy': 'TSL Academy',
  '/admin/events': 'Events, Calendar & Badges',
  '/admin/attendance': 'Event Passes & Attendance',
  '/admin/kiosk': 'Front-Desk Attendance Kiosk',
  '/admin/certificates': 'Certificates & Verification',
  '/admin/finance': 'Finance & Disputes',
  '/admin/marketing': 'Participant CRM & Campaigns',
  '/admin/newsletters': 'Company Newsletter Studio',
  '/admin/templates': 'Email & SMS Templates',
  '/admin/partners': 'Partners & Sponsors',
  '/admin/ads': 'Interactive Ads',
  '/admin/content': 'Media, Careers & Inquiries',
  '/admin/compliance': 'Compliance & Accessibility',
  '/admin/users': 'Users & RBAC',
  '/admin/account': 'My Account & Security',
  '/admin/analytics': 'SEO, Vitals & Monitoring',
  '/admin/backups': 'Backup & Restore',
  '/admin/system': 'System Configuration',
};

const DENSITY_STORAGE_KEY = 'tsl_admin_density';

const ADMIN_REALTIME_SHELL_TABLES = [
  'admin_notifications',
  'event_registrations',
  'registration_attendees',
  'invoices',
  'payment_challenges',
  'payment_receipts',
  'inquiries',
  'accessibility_feedback',
  'career_applications',
  'event_waitlist',
  'site_settings',
] as const;

const VALID_NOTIFICATION_CATEGORIES = new Set<AdminNotificationCategory>([
  'registration',
  'payment',
  'dispute',
  'inquiry',
  'career',
  'attendance',
  'receipt',
  'compliance',
  'system',
]);

const VALID_NOTIFICATION_SEVERITIES = new Set<AdminNotificationSeverity>([
  'info',
  'success',
  'warning',
  'urgent',
]);

function sanitizeAdminTargetRoute(raw: unknown): string {
  if (typeof raw !== 'string') return '/admin';
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/admin')) return '/admin';
  return trimmed;
}

function normalizeAdminNotification(raw: unknown): AdminNotificationItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id : '';
  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  const body = typeof rec.body === 'string' ? rec.body.trim() : '';
  if (!id || !title) return null;

  const rawCategory = String(rec.category ?? 'system') as AdminNotificationCategory;
  const category: AdminNotificationCategory = VALID_NOTIFICATION_CATEGORIES.has(rawCategory)
    ? rawCategory
    : 'system';

  const rawSeverity = String(rec.severity ?? 'info') as AdminNotificationSeverity;
  const severity: AdminNotificationSeverity = VALID_NOTIFICATION_SEVERITIES.has(rawSeverity)
    ? rawSeverity
    : 'info';

  const metadata =
    rec.metadata && typeof rec.metadata === 'object' && !Array.isArray(rec.metadata)
      ? (rec.metadata as Record<string, unknown>)
      : {};

  return {
    id,
    category,
    severity,
    title,
    body,
    target_route: sanitizeAdminTargetRoute(rec.target_route),
    entity_type: typeof rec.entity_type === 'string' ? rec.entity_type : null,
    entity_id: typeof rec.entity_id === 'string' ? rec.entity_id : null,
    metadata,
    is_read: Boolean(rec.is_read),
    read_by: typeof rec.read_by === 'string' ? rec.read_by : null,
    read_at: typeof rec.read_at === 'string' ? rec.read_at : null,
    created_at:
      typeof rec.created_at === 'string' && rec.created_at
        ? rec.created_at
        : new Date().toISOString(),
  };
}

function getSidebarPileCount(routePath: string, counts: AdminPileCounts): number {
  switch (routePath) {
    case '/admin/events':
      return counts.pendingRegistrations + counts.pendingWaitlist;
    case '/admin/attendance':
      return counts.pendingBadgePrints;
    case '/admin/finance':
      return counts.openChallenges;
    case '/admin/content':
      return counts.pendingInquiries + counts.pendingCareers;
    case '/admin/compliance':
      return counts.openAccessibility;
    default:
      return 0;
  }
}

interface AdminModuleSpec {
  path: string;
  label: string;
  required?: string | string[];
  render: () => ReactNode;
}

const ADMIN_MODULES: readonly AdminModuleSpec[] = [
  { path: '/admin', label: 'Operations Overview', render: () => <DashboardOverview /> },
  {
    path: '/admin/cms',
    label: 'Site & Page CMS',
    required: ['cms.view', 'cms.edit'],
    render: () => <CmsManager />,
  },
  {
    path: '/admin/team',
    label: 'Team & Faculty',
    required: ['cms.view', 'cms.edit'],
    render: () => <TeamFacultyManager />,
  },
  {
    path: '/admin/services',
    label: 'Advisory Services',
    required: 'services.manage',
    render: () => <ServicesManager />,
  },
  {
    path: '/admin/academy',
    label: 'TSL Academy',
    required: 'academy.manage',
    render: () => <AcademyManager />,
  },
  {
    path: '/admin/events',
    label: 'Events, Calendar & Badges',
    required: ['events.view', 'events.manage', 'events.checkin'],
    render: () => <EventsOperationsManager />,
  },
  {
    path: '/admin/attendance',
    label: 'Event Passes & Attendance',
    required: ['events.view', 'events.checkin', 'events.manage'],
    render: () => <AttendancePassManager />,
  },
  {
    path: '/admin/certificates',
    label: 'Certificates & Verification',
    required: 'certificates.manage',
    render: () => <CertificatesManager />,
  },
  {
    path: '/admin/finance',
    label: 'Finance & Disputes',
    required: ['finance.view', 'finance.manage'],
    render: () => <FinanceManager />,
  },
  {
    path: '/admin/marketing',
    label: 'Participant CRM & Campaigns',
    required: ['marketing.view', 'marketing.manage'],
    render: () => <MarketingCrmManager />,
  },
  {
    path: '/admin/newsletters',
    label: 'Company Newsletter Studio',
    required: ['marketing.view', 'marketing.manage', 'cms.edit'],
    render: () => <NewsletterManager />,
  },
  {
    path: '/admin/templates',
    label: 'Email & SMS Templates',
    required: ['marketing.view', 'marketing.manage', 'settings.manage', 'events.manage'],
    render: () => <NotificationTemplatesManager />,
  },
  {
    path: '/admin/partners',
    label: 'Partners & Sponsors',
    required: ['cms.view', 'cms.edit', 'events.view', 'events.manage'],
    render: () => <PartnersSponsorsManager />,
  },
  {
    path: '/admin/ads',
    label: 'Interactive Ads',
    required: 'ads.manage',
    render: () => <AdCampaignsManager />,
  },
  {
    path: '/admin/content',
    label: 'Media, Careers & Inquiries',
    required: ['media.manage', 'careers.manage', 'inquiries.manage'],
    render: () => <ContentMediaManager />,
  },
  {
    path: '/admin/compliance',
    label: 'Compliance & Accessibility',
    required: 'consent.view',
    render: () => <ComplianceManager />,
  },
  {
    path: '/admin/users',
    label: 'Users & RBAC',
    required: ['users.view', 'users.manage'],
    render: () => <UsersManagementManager />,
  },
  { path: '/admin/account', label: 'My Account & Security', render: () => <MyAccountManager /> },
  {
    path: '/admin/analytics',
    label: 'SEO, Vitals & Monitoring',
    required: ['settings.view', 'settings.manage', 'marketing.view', 'marketing.manage'],
    render: () => <MonitoringFunnelsManager />,
  },
  {
    path: '/admin/backups',
    label: 'Backup & Restore',
    required: 'settings.manage',
    render: () => <BackupRestoreManager />,
  },
  {
    path: '/admin/system',
    label: 'System Configuration',
    required: ['settings.view', 'settings.manage', 'finance.manage'],
    render: () => <SystemConfigManager />,
  },
];

const ADMIN_MODULE_MAP = new Map<string, AdminModuleSpec>(
  ADMIN_MODULES.map((spec) => [spec.path, spec])
);

function areActorsEqual(a: AdminActor | null, b: AdminActor | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.email === b.email &&
    a.full_name === b.full_name &&
    a.role === b.role &&
    a.avatar_url === b.avatar_url &&
    a.phone === b.phone &&
    a.organization === b.organization &&
    a.job_title === b.job_title &&
    a.department === b.department &&
    a.must_change_password === b.must_change_password &&
    a.mfa_enrolled === b.mfa_enrolled &&
    a.last_sign_in_at === b.last_sign_in_at &&
    a.created_at === b.created_at
  );
}

function areStringListsEqual(a: string[], b: string[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export default function AdminRouter() {
  const { settings } = useCms();
  const brandLogoUrl = settings.logo_url || TSL_DEFAULT_LOGO_URL;
  const brandName = settings.org_name || 'TSL Sustainability';
  const location = useLocation();
  const navigate = useNavigate();
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
  const setScrollContainerNode = useCallback((node: HTMLDivElement | null) => {
    scrollContainerRef.current = node;
    setScrollElement(node);
  }, []);

  const [authLoading, setAuthLoading] = useState(true);
  const [actor, setActor] = useState<AdminActor | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [unauthorizedUser, setUnauthorizedUser] = useState<{ email: string; role: string } | null>(
    null
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [loginNoticeError, setLoginNoticeError] = useState<string | null>(null);
  const [mfaChallengePending, setMfaChallengePending] = useState(false);
  const [currentAal, setCurrentAal] = useState<'aal1' | 'aal2' | null>(null);
  const [mfaRequiredRoles, setMfaRequiredRoles] = useState<string[]>([]);

  const hasBootstrappedAuthRef = useRef(false);
  const actorRef = useRef<AdminActor | null>(null);
  const permissionsRef = useRef<string[]>([]);
  const authRequestSeqRef = useRef(0);

  const [visitedRoutes, setVisitedRoutes] = useState<string[]>([]);
  const [lastSearchByRoute, setLastSearchByRoute] = useState<Record<string, string>>({});
  const scrollPositionsRef = useRef<Record<string, number>>({});
  const prevNormalizedPathRef = useRef<string>(location.pathname.replace(/\/+$/, '').toLowerCase());

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [pileCounts, setPileCounts] = useState<AdminPileCounts>(INITIAL_ADMIN_PILE_COUNTS);
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [realtimeLive, setRealtimeLive] = useState(false);
  const notificationsHydratedRef = useRef(false);
  const seenNotificationIdsRef = useRef<Set<string>>(new Set());
  const toastedNotifIdsRef = useRef<Set<string>>(new Set());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [density, setDensityState] = useState<AdminDensity>(() => {
    if (typeof window === 'undefined') return 'comfortable';
    return window.localStorage.getItem(DENSITY_STORAGE_KEY) === 'compact'
      ? 'compact'
      : 'comfortable';
  });

  const setDensity = useCallback((next: AdminDensity) => {
    setDensityState(next);
    try {
      window.localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const notify = useCallback((tone: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshMaintenance = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data } = await supabase
      .from('site_settings')
      .select('maintenance_mode, mfa_required_roles')
      .limit(1)
      .maybeSingle();
    if (data) {
      setMaintenanceMode(Boolean(data.maintenance_mode));
      const rawRoles = data.mfa_required_roles;
      setMfaRequiredRoles(Array.isArray(rawRoles) ? rawRoles.map(String) : []);
    }
  }, []);

  const refreshNotifications = useCallback(async (opts?: { silent?: boolean }) => {
    if (!isSupabaseConfigured) return;
    const silent = Boolean(opts?.silent);
    if (!silent) setNotificationsLoading(true);
    try {
      const { data, error } = await supabase
        .from('admin_notifications')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(40);
      if (!error && Array.isArray(data)) {
        const normalized = data
          .map((row) => normalizeAdminNotification(row))
          .filter((item): item is AdminNotificationItem => item !== null);
        seenNotificationIdsRef.current = new Set(normalized.map((item) => item.id));
        setNotifications(normalized);
      }
    } catch {
      // Keep existing list on transient errors or before migration rollout
    } finally {
      notificationsHydratedRef.current = true;
      if (!silent) setNotificationsLoading(false);
    }
  }, []);

  const refreshAdminCounts = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const [
      pendingRegsRes,
      challengesRes,
      inquiriesRes,
      careersRes,
      a11yRes,
      badgePrintsRes,
      waitlistRes,
      unreadNotifsRes,
    ] = await Promise.all([
      supabase
        .from('event_registrations')
        .select('id', { count: 'exact', head: true })
        .or('payment_status.eq.pending,status.eq.pending')
        .neq('status', 'cancelled'),
      supabase
        .from('payment_challenges')
        .select('id', { count: 'exact', head: true })
        .in('status', ['open', 'investigating']),
      supabase
        .from('inquiries')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'new'),
      supabase
        .from('career_applications')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'new'),
      supabase
        .from('accessibility_feedback')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'new'),
      supabase
        .from('registration_attendees')
        .select('id', { count: 'exact', head: true })
        .eq('checked_in', true)
        .eq('badge_printed', false),
      supabase
        .from('event_waitlist')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'waiting'),
      supabase
        .from('admin_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('is_read', false),
    ]);

    setPileCounts({
      pendingRegistrations: pendingRegsRes.error ? 0 : (pendingRegsRes.count ?? 0),
      openChallenges: challengesRes.error ? 0 : (challengesRes.count ?? 0),
      pendingInquiries: inquiriesRes.error ? 0 : (inquiriesRes.count ?? 0),
      pendingCareers: careersRes.error ? 0 : (careersRes.count ?? 0),
      openAccessibility: a11yRes.error ? 0 : (a11yRes.count ?? 0),
      pendingBadgePrints: badgePrintsRes.error ? 0 : (badgePrintsRes.count ?? 0),
      pendingWaitlist: waitlistRes.error ? 0 : (waitlistRes.count ?? 0),
      unreadNotifications: unreadNotifsRes.error ? 0 : (unreadNotifsRes.count ?? 0),
    });
  }, []);

  const handleSelectNotification = useCallback(
    (item: AdminNotificationItem) => {
      const targetRoute = sanitizeAdminTargetRoute(item.target_route);
      if (!item.is_read) {
        const nowIso = new Date().toISOString();
        const currentActorId = actorRef.current?.id ?? null;
        setNotifications((prev) =>
          prev.map((row) =>
            row.id === item.id
              ? { ...row, is_read: true, read_by: currentActorId, read_at: nowIso }
              : row
          )
        );
        setPileCounts((prev) => ({
          ...prev,
          unreadNotifications: Math.max(0, prev.unreadNotifications - 1),
        }));
        if (isSupabaseConfigured) {
          void supabase
            .from('admin_notifications')
            .update({ is_read: true, read_by: currentActorId, read_at: nowIso })
            .eq('id', item.id);
        }
      }
      navigate(targetRoute);
    },
    [navigate]
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    const nowIso = new Date().toISOString();
    const currentActorId = actorRef.current?.id ?? null;
    setNotifications((prev) =>
      prev.map((row) =>
        row.is_read
          ? row
          : { ...row, is_read: true, read_by: currentActorId, read_at: nowIso }
      )
    );
    setPileCounts((prev) => ({ ...prev, unreadNotifications: 0 }));
    if (!isSupabaseConfigured) return;
    try {
      const { error } = await supabase
        .from('admin_notifications')
        .update({ is_read: true, read_by: currentActorId, read_at: nowIso })
        .eq('is_read', false);
      if (error) {
        await Promise.all([refreshAdminCounts(), refreshNotifications({ silent: true })]);
      }
    } catch {
      await Promise.all([refreshAdminCounts(), refreshNotifications({ silent: true })]);
    }
  }, [refreshAdminCounts, refreshNotifications]);

  const resolveSession = useCallback(
    async (options?: { silent?: boolean; sessionOverride?: Session | null }) => {
      if (!isSupabaseConfigured) {
        actorRef.current = null;
        permissionsRef.current = [];
        hasBootstrappedAuthRef.current = true;
        setActor(null);
        setPermissions([]);
        setUnauthorizedUser(null);
        setAuthLoading(false);
        return;
      }

      const requestSeq = ++authRequestSeqRef.current;
      // Never unmount the active Admin workspace behind a loading screen once bootstrapped.
      const isSilent =
        Boolean(options?.silent) ||
        (hasBootstrappedAuthRef.current && Boolean(actorRef.current));

      if (!isSilent) {
        setAuthLoading(true);
      }
      setAuthError(null);

      try {
        const session =
          options && 'sessionOverride' in options
            ? (options.sessionOverride ?? null)
            : (await supabase.auth.getSession()).data.session;

        if (requestSeq !== authRequestSeqRef.current) return;

        if (!session?.user) {
          actorRef.current = null;
          permissionsRef.current = [];
          setActor(null);
          setPermissions([]);
          setUnauthorizedUser(null);
          setMfaChallengePending(false);
          setCurrentAal(null);
          return;
        }

        // Check Supabase MFA assurance level before mounting the Admin Console
        const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
        if (requestSeq !== authRequestSeqRef.current) return;
        const resolvedAal =
          aalData?.currentLevel === 'aal2'
            ? 'aal2'
            : aalData?.currentLevel === 'aal1'
              ? 'aal1'
              : null;
        setCurrentAal(resolvedAal);

        if (aalData?.nextLevel === 'aal2' && aalData?.currentLevel !== 'aal2') {
          actorRef.current = null;
          permissionsRef.current = [];
          setActor(null);
          setPermissions([]);
          setUnauthorizedUser(null);
          setMfaChallengePending(true);
          return;
        }
        setMfaChallengePending(false);

        const { data: profile, error } = await supabase
          .from('user_profiles')
          .select('*')
          .eq('id', session.user.id)
          .maybeSingle();

        if (requestSeq !== authRequestSeqRef.current) return;

        if (error) {
          // Preserve active workspace on transient network failures during background syncs.
          if (isSilent && actorRef.current) {
            return;
          }
          actorRef.current = null;
          permissionsRef.current = [];
          setActor(null);
          setPermissions([]);
          setAuthError(error.message);
          return;
        }

        if (!profile || !profile.is_active || !isAdminRole(profile.role)) {
          const roleLabel = profile?.role ? ROLE_LABELS[profile.role] : 'Member / Inactive';
          actorRef.current = null;
          permissionsRef.current = [];
          setActor(null);
          setPermissions([]);
          setUnauthorizedUser({
            email: session.user.email || 'Unknown account',
            role: roleLabel,
          });
          setLoginNoticeError(
            profile && !profile.is_active
              ? `Your account (${session.user.email || 'Unknown account'}) has been deactivated. Contact a Super Administrator for assistance.`
              : `Access denied for role "${roleLabel}". An active staff account is required to use the Admin Console.`
          );
          return;
        }

        const { data: permRows } = await supabase
          .from('role_permissions')
          .select('permission')
          .eq('role', profile.role);

        if (requestSeq !== authRequestSeqRef.current) return;

        const nextPermissions = (permRows ?? []).map((p) => p.permission);
        const nextActor: AdminActor = {
          id: profile.id,
          email: profile.email,
          full_name: profile.full_name,
          role: profile.role,
          avatar_url: profile.avatar_url,
          phone: profile.phone,
          organization: profile.organization,
          job_title: profile.job_title,
          department: profile.department,
          must_change_password: profile.must_change_password,
          mfa_enrolled: profile.mfa_enrolled,
          last_sign_in_at: profile.last_sign_in_at,
          created_at: profile.created_at,
        };

        if (!areStringListsEqual(permissionsRef.current, nextPermissions)) {
          permissionsRef.current = nextPermissions;
          setPermissions(nextPermissions);
        }
        setUnauthorizedUser(null);
        setLoginNoticeError(null);
        if (!areActorsEqual(actorRef.current, nextActor)) {
          actorRef.current = nextActor;
          setActor(nextActor);
        }
      } finally {
        if (requestSeq === authRequestSeqRef.current) {
          hasBootstrappedAuthRef.current = true;
          setAuthLoading(false);
        }
      }
    },
    []
  );

  const refreshProfile = useCallback(
    () => resolveSession({ silent: true }),
    [resolveSession]
  );

  useEffect(() => {
    void resolveSession({ silent: false });
    if (!isSupabaseConfigured) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        authRequestSeqRef.current += 1;
        actorRef.current = null;
        permissionsRef.current = [];
        hasBootstrappedAuthRef.current = true;
        setActor(null);
        setPermissions([]);
        setUnauthorizedUser(null);
        setAuthLoading(false);
        return;
      }

      if (event === 'TOKEN_REFRESHED') {
        // Supabase rotates access tokens silently on tab focus/timers; avoid touching UI state.
        if (actorRef.current && session?.user?.id === actorRef.current.id) {
          return;
        }
        if (!actorRef.current && session?.user) {
          void resolveSession({ silent: false, sessionOverride: session });
        }
        return;
      }

      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        // GoTrue re-emits SIGNED_IN when a background browser tab regains visibility.
        // Ignore duplicate events for the already-authenticated staff user to preserve form drafts.
        if (actorRef.current && session?.user?.id === actorRef.current.id) {
          return;
        }
        if (!session?.user && event === 'INITIAL_SESSION' && hasBootstrappedAuthRef.current && !actorRef.current) {
          return;
        }
        void resolveSession({
          silent: Boolean(actorRef.current),
          sessionOverride: session,
        });
        return;
      }

      if (event === 'USER_UPDATED') {
        void resolveSession({ silent: true, sessionOverride: session });
      }
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [resolveSession]);

  const normalizedPath = location.pathname.replace(/\/+$/, '').toLowerCase();
  const isKioskRoute =
    normalizedPath === '/admin/kiosk' || normalizedPath.startsWith('/admin/kiosk/');
  const activeModuleSpec = !isKioskRoute ? (ADMIN_MODULE_MAP.get(normalizedPath) ?? null) : null;
  const actorId = actor?.id ?? null;

  // Reset cached keep-alive panels & scroll state whenever the authenticated user changes or signs out
  useEffect(() => {
    setVisitedRoutes([]);
    setLastSearchByRoute({});
    scrollPositionsRef.current = {};
  }, [actorId]);

  // Register visited Admin module paths & remember each module's active query string (sub-tab/filter)
  useEffect(() => {
    if (!actorId || !activeModuleSpec) return;
    setVisitedRoutes((prev) => (prev.includes(normalizedPath) ? prev : [...prev, normalizedPath]));
    setLastSearchByRoute((prev) =>
      prev[normalizedPath] === location.search
        ? prev
        : { ...prev, [normalizedPath]: location.search }
    );
  }, [actorId, activeModuleSpec, normalizedPath, location.search]);

  // Global Ctrl+K / Cmd+K shortcut for Command Palette (disabled in distraction-free Kiosk mode)
  useEffect(() => {
    if (!actorId || isKioskRoute) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actorId, isKioskRoute]);

  // Update document title on route changes without churning Realtime subscriptions
  useEffect(() => {
    if (!actorId) return;
    const currentLabel = isKioskRoute
      ? ROUTE_TITLES['/admin/kiosk']
      : (ROUTE_TITLES[normalizedPath] ?? 'Admin Console');
    document.title = `${currentLabel} | TSL Sustainability Admin`;
  }, [actorId, isKioskRoute, normalizedPath]);

  // Subscribe ONCE per signed-in session for live notifications, sidebar pile counts & maintenance sync
  useEffect(() => {
    if (!actorId) {
      notificationsHydratedRef.current = false;
      seenNotificationIdsRef.current.clear();
      toastedNotifIdsRef.current.clear();
      setRealtimeLive(false);
      setNotifications([]);
      setPileCounts(INITIAL_ADMIN_PILE_COUNTS);
      return;
    }

    let mounted = true;
    let countsTimer: ReturnType<typeof setTimeout> | null = null;
    let maintenanceTimer: ReturnType<typeof setTimeout> | null = null;

    const scheduleCountsRefresh = () => {
      if (!mounted) return;
      if (countsTimer !== null) clearTimeout(countsTimer);
      countsTimer = setTimeout(() => {
        countsTimer = null;
        if (mounted) void refreshAdminCounts();
      }, 400);
    };

    const scheduleMaintenanceRefresh = () => {
      if (!mounted) return;
      if (maintenanceTimer !== null) clearTimeout(maintenanceTimer);
      maintenanceTimer = setTimeout(() => {
        maintenanceTimer = null;
        if (mounted) void refreshMaintenance();
      }, 350);
    };

    void Promise.all([
      refreshMaintenance(),
      refreshAdminCounts(),
      refreshNotifications({ silent: false }),
    ]);

    let channel: RealtimeChannel | null = null;
    if (isSupabaseConfigured) {
      let nextChannel = supabase.channel(`admin-shell-realtime-${actorId}`);
      for (const table of ADMIN_REALTIME_SHELL_TABLES) {
        nextChannel = nextChannel.on(
          'postgres_changes',
          { event: '*', schema: 'public', table },
          (payload) => {
            if (!mounted) return;
            if (table === 'site_settings') {
              scheduleMaintenanceRefresh();
              return;
            }
            if (table === 'admin_notifications') {
              if (payload.eventType === 'INSERT') {
                const incoming = normalizeAdminNotification(payload.new);
                if (incoming) {
                  const isNew = !seenNotificationIdsRef.current.has(incoming.id);
                  if (isNew) {
                    seenNotificationIdsRef.current.add(incoming.id);
                    setNotifications((prev) =>
                      prev.some((row) => row.id === incoming.id)
                        ? prev
                        : [incoming, ...prev].slice(0, 40)
                    );
                    if (!incoming.is_read) {
                      setPileCounts((prev) => ({
                        ...prev,
                        unreadNotifications: prev.unreadNotifications + 1,
                      }));
                    }
                  }
                  if (
                    notificationsHydratedRef.current &&
                    !toastedNotifIdsRef.current.has(incoming.id)
                  ) {
                    toastedNotifIdsRef.current.add(incoming.id);
                    if (toastedNotifIdsRef.current.size > 200) {
                      const firstId = toastedNotifIdsRef.current.values().next().value;
                      if (firstId) toastedNotifIdsRef.current.delete(firstId);
                    }
                    const tone = incoming.severity === 'success' ? 'success' : 'info';
                    const summary = incoming.body
                      ? `${incoming.title}: ${incoming.body}`
                      : incoming.title;
                    notify(
                      tone,
                      summary.length > 140 ? `${summary.slice(0, 137)}…` : summary
                    );
                  }
                }
                scheduleCountsRefresh();
                return;
              }
              if (payload.eventType === 'UPDATE') {
                const updated = normalizeAdminNotification(payload.new);
                if (updated) {
                  setNotifications((prev) =>
                    prev.map((row) => (row.id === updated.id ? updated : row))
                  );
                }
                scheduleCountsRefresh();
                return;
              }
              if (payload.eventType === 'DELETE') {
                const deletedId =
                  payload.old && typeof (payload.old as Record<string, unknown>).id === 'string'
                    ? String((payload.old as Record<string, unknown>).id)
                    : null;
                if (deletedId) {
                  seenNotificationIdsRef.current.delete(deletedId);
                  setNotifications((prev) => prev.filter((row) => row.id !== deletedId));
                }
                scheduleCountsRefresh();
                return;
              }
              return;
            }

            scheduleCountsRefresh();
          }
        );
      }

      channel = nextChannel.subscribe((status) => {
        if (!mounted) return;
        setRealtimeLive(status === 'SUBSCRIBED');
      });
    }

    const resyncAll = () => {
      if (!mounted) return;
      void Promise.all([
        refreshMaintenance(),
        refreshAdminCounts(),
        refreshNotifications({ silent: true }),
      ]);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        resyncAll();
      }
    };

    const handleOnline = () => {
      resyncAll();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      mounted = false;
      if (countsTimer !== null) clearTimeout(countsTimer);
      if (maintenanceTimer !== null) clearTimeout(maintenanceTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [actorId, notify, refreshAdminCounts, refreshMaintenance, refreshNotifications]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname, location.search]);

  // Preserve & restore each Admin module's scroll position when navigating between modules
  useEffect(() => {
    const container = scrollContainerRef.current;
    const prevPath = prevNormalizedPathRef.current;
    if (container && prevPath !== normalizedPath) {
      scrollPositionsRef.current[prevPath] = container.scrollTop;
    }
    prevNormalizedPathRef.current = normalizedPath;
    if (!container) return;
    const targetTop = scrollPositionsRef.current[normalizedPath] ?? 0;
    const rafId = window.requestAnimationFrame(() => {
      scrollContainerRef.current?.scrollTo({ top: targetTop, behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [normalizedPath]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const isSuperAdmin = actor?.role === 'super_admin';
  const hasPermission = useCallback(
    (key: string) => {
      if (!actor) return false;
      if (actor.role === 'super_admin') return true;
      return permissions.includes(key);
    },
    [actor, permissions]
  );

  const visibleNavGroups = useMemo(() => {
    if (!actor) return [];
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.permission || isSuperAdmin) return true;
        if (item.anyPermissions && item.anyPermissions.length > 0) {
          return item.anyPermissions.some((p) => permissions.includes(p));
        }
        return permissions.includes(item.permission);
      }),
    })).filter((g) => g.items.length > 0);
  }, [actor, isSuperAdmin, permissions]);

  const canAccess = useCallback(
    (required: string | string[]) => {
      if (!actor) return false;
      if (isSuperAdmin) return true;
      const list = Array.isArray(required) ? required : [required];
      return list.some((perm) => permissions.includes(perm));
    },
    [actor, isSuperAdmin, permissions]
  );

  const renderGuarded = useCallback(
    (required: string | string[], moduleLabel: string, element: ReactNode, dark = false) => {
      if (canAccess(required)) return element;
      return (
        <div
          role="alert"
          className={`max-w-xl mx-auto my-12 rounded-2xl border p-8 shadow-sm text-center space-y-4 ${
            dark
              ? 'bg-slate-900 border-slate-700 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          <span
            className={`inline-flex items-center justify-center w-12 h-12 rounded-full mx-auto ${
              dark ? 'bg-red-950 text-red-300' : 'bg-red-50 text-red-700'
            }`}
          >
            <ShieldCheck className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold tracking-tight">Access Restricted</h1>
            <p className={`text-sm leading-relaxed ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
              Your assigned role ({actor ? ROLE_LABELS[actor.role] : 'Staff'}) does not include
              permission to access <strong>{moduleLabel}</strong>. Contact a Super Administrator if
              you require additional privileges.
            </p>
          </div>
          <div className="pt-2">
            <Link
              to="/admin"
              className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
            >
              Return to Operations Overview
            </Link>
          </div>
        </div>
      );
    },
    [actor, canAccess]
  );

  const commandItems: CommandPaletteItem[] = useMemo(() => {
    const navCommands: CommandPaletteItem[] = visibleNavGroups.flatMap((group) =>
      group.items.map((item) => {
        const Icon = item.icon;
        const savedSearch =
          item.to === normalizedPath ? location.search : lastSearchByRoute[item.to];
        return {
          id: `nav-${item.to}`,
          label: item.label,
          group: group.group,
          keywords: item.keywords,
          to: savedSearch ? `${item.to}${savedSearch}` : item.to,
          icon: <Icon className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />,
        };
      })
    );
    if (
      actor &&
      (isSuperAdmin ||
        actor.role === 'admin' ||
        permissions.includes('events.checkin') ||
        permissions.includes('events.view'))
    ) {
      navCommands.push({
        id: 'nav-/admin/kiosk',
        label: 'Launch Full-Screen Attendance Kiosk',
        group: 'Events & Credentials',
        keywords: 'kiosk fullscreen front desk qr scanner pin checkin badge print',
        to: '/admin/kiosk',
        icon: <Monitor className="w-4 h-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />,
      });
    }
    navCommands.push(
      {
        id: 'action-density',
        label:
          density === 'comfortable'
            ? 'Switch table density to Compact'
            : 'Switch table density to Comfortable',
        group: 'Preferences',
        keywords: 'density rows compact comfortable table',
        icon: <Rows3 className="w-4 h-4 text-slate-600" strokeWidth={1.75} aria-hidden="true" />,
        onSelect: () => setDensity(density === 'comfortable' ? 'compact' : 'comfortable'),
      },
      {
        id: 'action-live-site',
        label: 'Open Live Public Website',
        group: 'Navigation',
        keywords: 'public site preview',
        icon: <ExternalLink className="w-4 h-4 text-slate-600" strokeWidth={1.75} aria-hidden="true" />,
        onSelect: () => {
          window.open('/', '_blank', 'noopener,noreferrer');
        },
      }
    );
    return navCommands;
  }, [
    visibleNavGroups,
    actor,
    isSuperAdmin,
    permissions,
    density,
    setDensity,
    normalizedPath,
    location.search,
    lastSearchByRoute,
  ]);

  const handleSignOut = async () => {
    authRequestSeqRef.current += 1;
    await supabase.auth.signOut();
    actorRef.current = null;
    permissionsRef.current = [];
    setActor(null);
    setPermissions([]);
    setUnauthorizedUser(null);
    setMfaChallengePending(false);
    setCurrentAal(null);
    setVisitedRoutes([]);
    setLastSearchByRoute({});
    scrollPositionsRef.current = {};
    setPileCounts(INITIAL_ADMIN_PILE_COUNTS);
    setNotifications([]);
    setRealtimeLive(false);
    notificationsHydratedRef.current = false;
    seenNotificationIdsRef.current.clear();
    toastedNotifIdsRef.current.clear();
  };

  const adminContextValue = useMemo(
    () =>
      actor
        ? {
            actor,
            permissions,
            hasPermission,
            isSuperAdmin,
            density,
            setDensity,
            notify,
            refreshMaintenance,
            refreshProfile,
            pileCounts,
            realtimeLive,
            refreshAdminCounts,
          }
        : null,
    [
      actor,
      permissions,
      hasPermission,
      isSuperAdmin,
      density,
      setDensity,
      notify,
      refreshMaintenance,
      refreshProfile,
      pileCounts,
      realtimeLive,
      refreshAdminCounts,
    ]
  );

  const mountedModulePaths = useMemo(() => {
    if (!activeModuleSpec) return visitedRoutes;
    return visitedRoutes.includes(activeModuleSpec.path)
      ? visitedRoutes
      : [...visitedRoutes, activeModuleSpec.path];
  }, [visitedRoutes, activeModuleSpec]);

  // Dedicated password-reset & invite-acceptance routes must work regardless of session state
  if (normalizedPath === '/admin/forgot-password') {
    return <AdminForgotPassword />;
  }
  if (normalizedPath === '/admin/reset-password') {
    return <AdminResetPassword mode="reset" />;
  }
  if (normalizedPath === '/admin/accept-invite') {
    return <AdminResetPassword mode="invite" />;
  }

  if (authLoading) {
    return (
      <div className="min-h-dvh bg-[#FAFBF9] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl px-8 py-6 shadow-sm text-center space-y-3">
          <img
            src={brandLogoUrl}
            alt={brandName}
            width={44}
            height={44}
            className="w-11 h-11 rounded-xl border border-slate-200 bg-white p-1.5 object-contain mx-auto"
          />
          <div className="w-7 h-7 border-2 border-[#0C6460] border-t-transparent rounded-full motion-safe:animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-800">Verifying TSL Admin Session…</p>
        </div>
      </div>
    );
  }

  if (mfaChallengePending || !actor || !adminContextValue) {
    return (
      <AdminLogin
        externalError={authError || loginNoticeError}
        unauthorizedUser={unauthorizedUser}
        onSignOutUnauthorized={handleSignOut}
        onAuthDenied={(msg) => setLoginNoticeError(msg)}
        onClearExternalError={() => {
          setAuthError(null);
          setLoginNoticeError(null);
        }}
        mfaChallengeRequired={mfaChallengePending}
        onMfaVerified={() => resolveSession({ silent: false })}
        onCancelMfa={handleSignOut}
      />
    );
  }

  if (isKioskRoute) {
    return (
      <AdminContext.Provider value={adminContextValue}>
        <div className="min-h-dvh bg-slate-950 text-white">
          <Suspense
            fallback={
              <div className="min-h-dvh flex items-center justify-center p-6 bg-slate-950 text-slate-200">
                <div className="text-center space-y-3">
                  <span className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white p-1.5 ring-1 ring-white/20 mx-auto">
                    <img
                      src={brandLogoUrl}
                      alt={brandName}
                      width={36}
                      height={36}
                      className="w-full h-full object-contain"
                    />
                  </span>
                  <div className="w-7 h-7 border-2 border-emerald-400 border-t-transparent rounded-full motion-safe:animate-spin mx-auto" />
                  <p className="text-sm font-semibold">Loading Front-Desk Attendance Kiosk…</p>
                </div>
              </div>
            }
          >
            <Routes>
              <Route
                path="kiosk"
                element={renderGuarded(
                  ['events.view', 'events.checkin', 'events.manage'],
                  'Front-Desk Attendance Kiosk',
                  <AttendanceKioskPage />,
                  true
                )}
              />
              <Route
                path="kiosk/:eventId"
                element={renderGuarded(
                  ['events.view', 'events.checkin', 'events.manage'],
                  'Front-Desk Attendance Kiosk',
                  <AttendanceKioskPage />,
                  true
                )}
              />
              <Route path="*" element={<Navigate to="/admin/kiosk" replace />} />
            </Routes>
          </Suspense>
          <AdminToastList toasts={toasts} onDismiss={dismissToast} />
        </div>
      </AdminContext.Provider>
    );
  }

  const currentTitle = ROUTE_TITLES[normalizedPath] ?? 'Operations Overview';

  const sidebarContent = (collapsed: boolean) => (
    <div className="flex flex-col h-full min-h-0">
      <div
        className={`h-16 flex items-center justify-between border-b border-slate-800 shrink-0 ${
          collapsed ? 'px-2 gap-1' : 'px-4 gap-2'
        }`}
      >
        <Link
          to="/admin"
          aria-label={`${brandName} Admin Console`}
          className="flex items-center gap-2.5 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-lg"
        >
          <span className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-white p-1 ring-1 ring-white/15 shrink-0">
            <img
              src={brandLogoUrl}
              alt={brandName}
              width={36}
              height={36}
              className="w-7 h-7 object-contain"
            />
          </span>
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate leading-tight">{brandName}</p>
              <p className="text-[11px] text-emerald-300/90 truncate">Admin Console</p>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={() => setSidebarCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar navigation' : 'Collapse sidebar navigation'}
          className={`hidden lg:inline-flex items-center justify-center h-9 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
            collapsed ? 'w-8' : 'w-9'
          }`}
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ChevronLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>
      </div>

      <nav
        aria-label="Admin Console Navigation"
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-4 space-y-5"
      >
        {visibleNavGroups.map((group) => (
          <div key={group.group} className="space-y-1">
            {!collapsed && (
              <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {group.group}
              </p>
            )}
            <ul role="list" className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const savedSearch =
                  item.to === normalizedPath ? location.search : lastSearchByRoute[item.to];
                const navTarget = savedSearch ? `${item.to}${savedSearch}` : item.to;
                const pileCount = getSidebarPileCount(item.to, pileCounts);
                const pileBadgeText = pileCount > 99 ? '99+' : String(pileCount);
                return (
                  <li key={item.to}>
                    <NavLink
                      to={navTarget}
                      end={item.end}
                      title={
                        collapsed
                          ? pileCount > 0
                            ? `${item.label} (${pileCount} pending)`
                            : item.label
                          : undefined
                      }
                      aria-label={
                        pileCount > 0 ? `${item.label}, ${pileCount} pending` : undefined
                      }
                      className={({ isActive }) =>
                        `relative flex items-center gap-2.5 min-h-[42px] px-2.5 py-2 rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                          isActive
                            ? 'bg-[#0C6460] text-white'
                            : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                        } ${collapsed ? 'justify-center' : ''}`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <Icon
                            className="w-4 h-4 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {!collapsed && <span className="truncate flex-1">{item.label}</span>}
                          {pileCount > 0 && !collapsed && (
                            <span
                              aria-hidden="true"
                              className={`ml-auto inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded-full text-[11px] font-bold tabular-nums border shrink-0 ${
                                isActive
                                  ? 'bg-white/20 text-white border-white/25'
                                  : 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                              }`}
                            >
                              {pileBadgeText}
                            </span>
                          )}
                          {pileCount > 0 && collapsed && (
                            <span
                              aria-hidden="true"
                              className="absolute top-1 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#B45309] text-white text-[10px] font-bold tabular-nums leading-none inline-flex items-center justify-center ring-2 ring-slate-950"
                            >
                              {pileBadgeText}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="p-3 border-t border-slate-800 shrink-0">
        {!collapsed ? (
          <Link
            to="/admin/account"
            className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-slate-800/80 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#024526] text-emerald-100 text-xs font-bold shrink-0">
              {actor.full_name.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{actor.full_name}</p>
              <p className="text-[11px] text-slate-400 truncate">{actor.email}</p>
            </div>
          </Link>
        ) : (
          <Link
            to="/admin/account"
            aria-label="My Account and Security"
            className="flex items-center justify-center w-10 h-10 mx-auto rounded-full bg-[#024526] text-emerald-100 text-xs font-bold hover:bg-[#0C6460] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
          >
            {actor.full_name.slice(0, 2).toUpperCase()}
          </Link>
        )}
      </div>
    </div>
  );

  return (
    <AdminContext.Provider value={adminContextValue}>
      <div className="h-dvh overflow-hidden bg-[#FAFBF9] text-slate-900 flex print:h-auto print:overflow-visible">
        <a href="#admin-main-content" className="skip-link visually-hidden focus:not-sr-only">
          Skip to main content
        </a>

        {/* Desktop Collapsible Sidebar (locked full viewport height, scrolls independently) */}
        <aside
          className={`hidden lg:flex flex-col h-full bg-slate-950 text-white shrink-0 border-r border-slate-800 overflow-hidden no-print transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[88px]' : 'w-64'
          }`}
        >
          {sidebarContent(sidebarCollapsed)}
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation menu"
            className="fixed inset-0 z-50 lg:hidden flex no-print"
          >
            <div
              className="fixed inset-0 bg-slate-950/60"
              aria-hidden="true"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 h-full w-72 max-w-[85vw] bg-slate-950 text-white flex flex-col overflow-hidden shadow-2xl">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="absolute top-2.5 right-2.5 inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300"
              >
                <X className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              </button>
              {sidebarContent(false)}
            </aside>
          </div>
        )}

        {/* Main Workspace Shell (independent vertical scroll pane below locked header) */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden print:overflow-visible">
          {/* Top Operational Header */}
          <header className="shrink-0 z-30 h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-3 no-print">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open admin navigation menu"
                className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-slate-700 hover:bg-slate-100 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Menu className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
              </button>

              {/* Compact Route Indicator */}
              <span className="hidden xl:inline-flex items-center gap-1.5 text-xs text-slate-500 min-w-0">
                <Link to="/admin" className="hover:text-[#0C6460] font-medium">
                  Admin
                </Link>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-semibold text-slate-900 truncate">{currentTitle}</span>
              </span>

              {/* Command Palette Trigger */}
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                aria-label="Open quick command palette (Ctrl K)"
                className="inline-flex items-center justify-center gap-2 min-h-[44px] min-w-[44px] px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Search className="w-3.5 h-3.5 text-slate-500" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">Quick jump…</span>
                <kbd className="hidden md:inline-block px-1.5 py-0.5 text-[10px] font-mono bg-white border border-slate-200 rounded text-slate-600">
                  Ctrl&nbsp;K
                </kbd>
              </button>

              {/* Live Maintenance Pill */}
              <Link
                to="/admin/system?tab=maintenance"
                aria-label={
                  maintenanceMode
                    ? 'System status: Maintenance Mode'
                    : 'System status: Operational'
                }
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] ${
                  maintenanceMode
                    ? 'bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200'
                    : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                {maintenanceMode ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <span className="w-2 h-2 rounded-full bg-emerald-600" aria-hidden="true" />
                )}
                <span className="hidden md:inline">
                  {maintenanceMode ? 'Maintenance Mode' : 'Operational'}
                </span>
              </Link>

              {/* Realtime Feed Status Indicator */}
              <span
                role="status"
                aria-live="polite"
                title={
                  realtimeLive
                    ? 'Realtime updates connected'
                    : 'Synchronizing realtime connection'
                }
                className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 ${
                  realtimeLive
                    ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
                    : 'bg-amber-50 text-[#92400E] border-amber-200'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    realtimeLive ? 'bg-emerald-600' : 'bg-[#B45309]'
                  }`}
                  aria-hidden="true"
                />
                <span>{realtimeLive ? 'Live' : 'Syncing'}</span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Live Activity & Notifications Center */}
              <AdminNotificationsPopover
                notifications={notifications}
                unreadCount={pileCounts.unreadNotifications}
                realtimeLive={realtimeLive}
                loading={notificationsLoading}
                onSelectNotification={handleSelectNotification}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onRefresh={async () => {
                  await Promise.all([
                    refreshAdminCounts(),
                    refreshNotifications({ silent: false }),
                  ]);
                }}
              />

              {/* Density Toggle */}
              <button
                type="button"
                onClick={() => setDensity(density === 'comfortable' ? 'compact' : 'comfortable')}
                aria-label={`Switch table density (currently ${density})`}
                title={`Table density: ${density}`}
                className="hidden sm:inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <Rows3 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>

              {/* Account Link + Role Badge */}
              <Link
                to="/admin/account"
                className="hidden md:inline-flex items-center gap-2 min-h-[44px] px-2.5 py-1.5 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <span className="text-xs font-semibold text-slate-900 max-w-[130px] truncate">
                  {actor.full_name}
                </span>
                <span
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded-full border ${ROLE_BADGE_CLASSES[actor.role]}`}
                >
                  {ROLE_LABELS[actor.role]}
                </span>
              </Link>

              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="View live public site in new tab"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460]"
              >
                <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden lg:inline">Live Site</span>
              </a>

              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out of Admin Console"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>

          {/* Forced Password Change Banner */}
          {actor.must_change_password && normalizedPath !== '/admin/account' && (
            <div
              role="alert"
              className="shrink-0 bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-amber-950 no-print"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#B45309] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="font-medium">
                  Your account requires a password update before continuing administrative work.
                </span>
              </div>
              <Link
                to="/admin/account"
                className="inline-flex items-center min-h-[36px] px-3 py-1.5 text-xs font-semibold text-white bg-[#B45309] hover:bg-[#92400E] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B45309]"
              >
                Update Password Now
              </Link>
            </div>
          )}

          {/* Mandatory Role-Based TOTP 2FA Enforcement Banner */}
          {mfaRequiredRoles.includes(actor.role) &&
            (!actor.mfa_enrolled || currentAal !== 'aal2') &&
            normalizedPath !== '/admin/account' && (
              <div
                role="alert"
                className="shrink-0 bg-red-50 border-b border-red-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-sm text-red-950 no-print"
              >
                <div className="flex items-center gap-2">
                  <ShieldAlert
                    className="w-4 h-4 text-red-700 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="font-medium">
                    Two-Factor Authentication (TOTP 2FA) is mandatory for{' '}
                    <strong>{ROLE_LABELS[actor.role]}</strong> accounts. Enroll an authenticator app
                    to unlock full administrative access.
                  </span>
                </div>
                <Link
                  to="/admin/account"
                  className="inline-flex items-center min-h-[44px] px-3.5 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
                >
                  Configure 2FA Now
                </Link>
              </div>
            )}

          {/* Independently Scrollable Module Content Area */}
          <div
            ref={setScrollContainerNode}
            className="flex-1 min-h-0 overflow-y-auto overscroll-contain print:overflow-visible"
          >
            <main
              id="admin-main-content"
              tabIndex={-1}
              className="p-4 sm:p-6 lg:p-8 pb-20 max-w-[1600px] w-full mx-auto min-w-0"
            >
            {mfaRequiredRoles.includes(actor.role) &&
            !actor.mfa_enrolled &&
            normalizedPath !== '/admin/account' ? (
              <div
                role="alert"
                className="max-w-xl mx-auto my-12 rounded-2xl border border-red-200 bg-white p-8 shadow-sm text-center space-y-4"
              >
                <span className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-red-50 text-red-700 mx-auto">
                  <ShieldAlert className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="space-y-1.5">
                  <h1 className="text-lg font-bold text-slate-900 tracking-tight">
                    Two-Factor Authentication Setup Required
                  </h1>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    TSL Sustainability security policy requires{' '}
                    <strong>{ROLE_LABELS[actor.role]}</strong> staff to enroll an authenticator app
                    (TOTP 2FA) before accessing operational modules.
                  </p>
                </div>
                <div className="pt-2">
                  <Link
                    to="/admin/account"
                    className="inline-flex items-center justify-center min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0C6460] hover:bg-[#094F4C] rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0C6460] focus-visible:ring-offset-2"
                  >
                    Set Up Authenticator App in My Account
                  </Link>
                </div>
              </div>
            ) : !activeModuleSpec ? (
              <Navigate to="/admin" replace />
            ) : (
              mountedModulePaths.map((modulePath) => {
                const spec = ADMIN_MODULE_MAP.get(modulePath);
                if (!spec) return null;
                const isActive = modulePath === normalizedPath;
                return (
                  <div
                    key={modulePath}
                    hidden={!isActive}
                    aria-hidden={!isActive || undefined}
                    className={isActive ? 'block' : 'hidden print:hidden'}
                  >
                    <AdminModuleActiveContext.Provider value={isActive}>
                      <Suspense
                        fallback={
                          <div className="py-16 text-center text-sm font-medium text-slate-500">
                            Loading module…
                          </div>
                        }
                      >
                        {spec.required
                          ? renderGuarded(spec.required, spec.label, spec.render())
                          : spec.render()}
                      </Suspense>
                    </AdminModuleActiveContext.Provider>
                  </div>
                );
              })
            )}
            </main>
          </div>
        </div>

        <AdminBackToTop
          scrollContainerRef={scrollContainerRef}
          scrollContainer={scrollElement}
        />
        <AdminCommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
          items={commandItems}
        />
        <AdminToastList toasts={toasts} onDismiss={dismissToast} />
      </div>
    </AdminContext.Provider>
  );
}
