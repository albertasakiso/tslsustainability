import { lazy, Suspense, useEffect, type ComponentType } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { CmsProvider, useCms } from './context/CmsContext';
import { SiteLayout } from './components/layout/SiteLayout';
import { ToastProvider } from './components/ui';

// Keep HomePage eager for instant initial LCP
import { HomePage } from './pages/public/HomePage';

// Preloadable lazy component wrapper: when `.preload()` finishes before mount,
// renders synchronously on first pass without tripping React's 300ms <Suspense> fallback throttle.
function lazyPreloadable(factory: () => Promise<{ default: ComponentType }>) {
  let Resolved: ComponentType | null = null;
  let pending: Promise<{ default: ComponentType }> | null = null;

  const load = () => {
    if (!pending) {
      pending = factory().then((mod) => {
        Resolved = mod.default;
        return mod;
      });
    }
    return pending;
  };

  const Lazy = lazy(load);

  const Wrapped = () => {
    if (Resolved) {
      const SyncComponent = Resolved;
      return <SyncComponent />;
    }
    return <Lazy />;
  };

  Wrapped.preload = load;
  return Wrapped;
}

// Lazy-loaded Public Pages (code-split to minimize root entry JS & TBT)
const AboutPage = lazyPreloadable(() =>
  import('./pages/public/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const ServicesPage = lazyPreloadable(() =>
  import('./pages/public/ServicesPage').then((m) => ({ default: m.ServicesPage }))
);
const ServiceDetailPage = lazyPreloadable(() =>
  import('./pages/public/ServiceDetailPage').then((m) => ({ default: m.ServiceDetailPage }))
);
const EsgHubPage = lazyPreloadable(() =>
  import('./pages/public/EsgHubPage').then((m) => ({ default: m.EsgHubPage }))
);
const AcademyPage = lazyPreloadable(() =>
  import('./pages/public/AcademyPage').then((m) => ({ default: m.AcademyPage }))
);
const ProgramDetailPage = lazyPreloadable(() =>
  import('./pages/public/ProgramDetailPage').then((m) => ({ default: m.ProgramDetailPage }))
);
const EventsPage = lazyPreloadable(() =>
  import('./pages/public/EventsPage').then((m) => ({ default: m.EventsPage }))
);
const EventDetailPage = lazyPreloadable(() =>
  import('./pages/public/EventDetailPage').then((m) => ({ default: m.EventDetailPage }))
);
const NewsPage = lazyPreloadable(() =>
  import('./pages/public/NewsPage').then((m) => ({ default: m.NewsPage }))
);
const ArticleDetailPage = lazyPreloadable(() =>
  import('./pages/public/ArticleDetailPage').then((m) => ({ default: m.ArticleDetailPage }))
);
const NewslettersPage = lazyPreloadable(() =>
  import('./pages/public/NewslettersPage').then((m) => ({ default: m.NewslettersPage }))
);
const GalleryPage = lazyPreloadable(() =>
  import('./pages/public/GalleryPage').then((m) => ({ default: m.GalleryPage }))
);
const CareersPage = lazyPreloadable(() =>
  import('./pages/public/CareersPage').then((m) => ({ default: m.CareersPage }))
);
const ContactPage = lazyPreloadable(() =>
  import('./pages/public/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const VerifyCertificatePage = lazyPreloadable(() =>
  import('./pages/public/VerifyCertificatePage').then((m) => ({
    default: m.VerifyCertificatePage,
  }))
);
const MyPassPortalPage = lazyPreloadable(() =>
  import('./pages/public/MyPassPortalPage').then((m) => ({
    default: m.MyPassPortalPage,
  }))
);
const UnsubscribePage = lazyPreloadable(() =>
  import('./pages/public/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage }))
);
const VenueCheckInPage = lazyPreloadable(() =>
  import('./pages/public/VenueCheckInPage').then((m) => ({ default: m.VenueCheckInPage }))
);
const QrLinkLandingPage = lazyPreloadable(() =>
  import('./pages/public/QrLinkLandingPage').then((m) => ({ default: m.QrLinkLandingPage }))
);
const PrivacyPolicyPage = lazyPreloadable(() =>
  import('./pages/public/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const CookiePolicyPage = lazyPreloadable(() =>
  import('./pages/public/CookiePolicyPage').then((m) => ({ default: m.CookiePolicyPage }))
);
const TermsPage = lazyPreloadable(() =>
  import('./pages/public/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const AccessibilityStatementPage = lazyPreloadable(() =>
  import('./pages/public/AccessibilityStatementPage').then((m) => ({
    default: m.AccessibilityStatementPage,
  }))
);
const NotFoundPage = lazyPreloadable(() =>
  import('./pages/public/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

// Lazy-loaded Enterprise Admin Dashboard (isolated bundle, bypasses MaintenanceGate)
const AdminRouter = lazyPreloadable(() => import('./pages/admin/AdminRouter'));

// Preload the active lazy route chunk at module boot in parallel with site_settings
// so inner routes resolve synchronously on first render with zero Suspense fallback delay.
function preloadRouteChunk(pathname: string): void {
  const p = pathname.replace(/\/+$/, '').toLowerCase() || '/';
  if (p === '/' || p === '/home') return;
  if (p.startsWith('/admin')) {
    void AdminRouter.preload();
    return;
  }
  if (p === '/about') {
    void AboutPage.preload();
  } else if (p === '/services') {
    void ServicesPage.preload();
  } else if (p.startsWith('/services/')) {
    void ServiceDetailPage.preload();
  } else if (p === '/esg') {
    void EsgHubPage.preload();
  } else if (p === '/academy') {
    void AcademyPage.preload();
  } else if (p.startsWith('/academy/')) {
    void ProgramDetailPage.preload();
  } else if (p === '/events' || p === '/events/payment-callback' || p === '/register') {
    void EventsPage.preload();
  } else if (p.startsWith('/events/')) {
    void EventDetailPage.preload();
  } else if (p === '/insights' || p === '/news' || p === '/blog') {
    void NewsPage.preload();
  } else if (p.startsWith('/insights/') || p.startsWith('/news/')) {
    void ArticleDetailPage.preload();
  } else if (p === '/newsletters' || p.startsWith('/newsletters/')) {
    void NewslettersPage.preload();
  } else if (p === '/gallery' || p.startsWith('/gallery/')) {
    void GalleryPage.preload();
  } else if (p === '/careers' || p.startsWith('/careers/')) {
    void CareersPage.preload();
  } else if (p === '/contact' || p === '/request') {
    void ContactPage.preload();
  } else if (p === '/verify' || p.startsWith('/verify/')) {
    void VerifyCertificatePage.preload();
  } else if (p === '/my-pass' || p.startsWith('/my-pass/') || p === '/disputes') {
    void MyPassPortalPage.preload();
  } else if (p === '/unsubscribe') {
    void UnsubscribePage.preload();
  } else if (p === '/checkin' || p.startsWith('/checkin/')) {
    void VenueCheckInPage.preload();
  } else if (p.startsWith('/q/')) {
    void QrLinkLandingPage.preload();
  } else if (p === '/privacy') {
    void PrivacyPolicyPage.preload();
  } else if (p === '/cookies') {
    void CookiePolicyPage.preload();
  } else if (p === '/terms') {
    void TermsPage.preload();
  } else if (p === '/accessibility') {
    void AccessibilityStatementPage.preload();
  }
}

if (typeof window !== 'undefined') {
  preloadRouteChunk(window.location.pathname);
}

function WebMcpBridge() {
  const navigate = useNavigate();
  const { openSearch } = useCms();

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('modelContext' in navigator)) {
      return;
    }
    let disposed = false;
    let dispose: (() => void) | undefined;

    void import('./lib/webmcp')
      .then(({ registerTslWebMcpTools }) => {
        if (disposed) return;
        dispose = registerTslWebMcpTools({
          navigate: (path) => navigate(path),
          onSearch: (q) => openSearch(q),
        });
      })
      .catch(() => {
        // Ignore dynamic WebMCP import failure in unsupported runtimes
      });

    return () => {
      disposed = true;
      dispose?.();
    };
  }, [navigate, openSearch]);

  return null;
}

function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (!import.meta.env.PROD) return;

    const registerSw = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Ignore registration errors in restricted or private contexts
      });
    };

    if (document.readyState === 'complete') {
      registerSw();
      return;
    }
    window.addEventListener('load', registerSw, { once: true });
    return () => window.removeEventListener('load', registerSw);
  }, []);

  return null;
}

function AdminLoadingFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-slate-50 p-6">
      <div className="text-center" role="status" aria-live="polite">
        <div className="mx-auto h-9 w-9 rounded-full border-3 border-[#0C6460] border-t-transparent motion-safe:animate-spin" />
        <p className="mt-3 text-sm font-semibold text-slate-700">Loading TSL Admin Console…</p>
      </div>
    </div>
  );
}

function PublicRouteFallback() {
  return (
    <div className="mx-auto flex min-h-screen max-w-7xl items-center justify-center px-4 py-16">
      <div className="text-center" role="status" aria-live="polite">
        <div className="mx-auto h-8 w-8 rounded-full border-2 border-[#0C6460] border-t-transparent motion-safe:animate-spin" />
        <p className="mt-3 text-xs font-semibold text-slate-600">Loading page…</p>
      </div>
    </div>
  );
}

function LazyPublic({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<PublicRouteFallback />}>{children}</Suspense>;
}

export function App() {
  return (
    <CmsProvider>
      <ToastProvider>
        <BrowserRouter>
          <WebMcpBridge />
          <ServiceWorkerRegistrar />
          <Routes>
            {/* Admin Console (lazy-loaded & accessible even during Maintenance Mode) */}
            <Route
              path="/admin/*"
              element={
                <Suspense fallback={<AdminLoadingFallback />}>
                  <AdminRouter />
                </Suspense>
              }
            />

            {/* Standalone Mobile-First Venue Entrance Self-Check-In Portal */}
            <Route
              path="/checkin"
              element={
                <LazyPublic>
                  <VenueCheckInPage />
                </LazyPublic>
              }
            />
            <Route
              path="/checkin/:slug"
              element={
                <LazyPublic>
                  <VenueCheckInPage />
                </LazyPublic>
              }
            />

            {/* Public Platform Routes */}
            <Route element={<SiteLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/home" element={<Navigate to="/" replace />} />
              <Route path="/about" element={<LazyPublic><AboutPage /></LazyPublic>} />
              <Route path="/services" element={<LazyPublic><ServicesPage /></LazyPublic>} />
              <Route path="/services/:slug" element={<LazyPublic><ServiceDetailPage /></LazyPublic>} />
              <Route path="/esg" element={<LazyPublic><EsgHubPage /></LazyPublic>} />
              <Route path="/academy" element={<LazyPublic><AcademyPage /></LazyPublic>} />
              <Route path="/academy/:slug" element={<LazyPublic><ProgramDetailPage /></LazyPublic>} />
              <Route path="/events" element={<LazyPublic><EventsPage /></LazyPublic>} />
              <Route path="/events/payment-callback" element={<LazyPublic><EventsPage /></LazyPublic>} />
              <Route path="/events/:slug" element={<LazyPublic><EventDetailPage /></LazyPublic>} />
              <Route path="/insights" element={<LazyPublic><NewsPage /></LazyPublic>} />
              <Route path="/insights/:slug" element={<LazyPublic><ArticleDetailPage /></LazyPublic>} />
              <Route path="/news" element={<LazyPublic><NewsPage /></LazyPublic>} />
              <Route path="/news/:slug" element={<LazyPublic><ArticleDetailPage /></LazyPublic>} />
              <Route path="/newsletters" element={<LazyPublic><NewslettersPage /></LazyPublic>} />
              <Route path="/newsletters/:slug" element={<LazyPublic><NewslettersPage /></LazyPublic>} />
              <Route path="/blog" element={<Navigate to="/insights" replace />} />
              <Route path="/gallery" element={<LazyPublic><GalleryPage /></LazyPublic>} />
              <Route path="/gallery/:slug" element={<LazyPublic><GalleryPage /></LazyPublic>} />
              <Route path="/careers" element={<LazyPublic><CareersPage /></LazyPublic>} />
              <Route path="/careers/:slug" element={<LazyPublic><CareersPage /></LazyPublic>} />
              <Route path="/contact" element={<LazyPublic><ContactPage /></LazyPublic>} />
              <Route path="/request" element={<Navigate to="/contact?tab=rfp" replace />} />
              <Route path="/register" element={<Navigate to="/events" replace />} />
              <Route path="/q" element={<Navigate to="/events" replace />} />
              <Route path="/q/:code" element={<LazyPublic><QrLinkLandingPage /></LazyPublic>} />
              <Route path="/verify" element={<LazyPublic><VerifyCertificatePage /></LazyPublic>} />
              <Route path="/verify/:code" element={<LazyPublic><VerifyCertificatePage /></LazyPublic>} />
              <Route path="/my-pass" element={<LazyPublic><MyPassPortalPage /></LazyPublic>} />
              <Route path="/my-pass/:code" element={<LazyPublic><MyPassPortalPage /></LazyPublic>} />
              <Route path="/disputes" element={<Navigate to="/my-pass?tab=dispute" replace />} />
              <Route path="/unsubscribe" element={<LazyPublic><UnsubscribePage /></LazyPublic>} />
              <Route path="/privacy" element={<LazyPublic><PrivacyPolicyPage /></LazyPublic>} />
              <Route path="/cookies" element={<LazyPublic><CookiePolicyPage /></LazyPublic>} />
              <Route path="/terms" element={<LazyPublic><TermsPage /></LazyPublic>} />
              <Route
                path="/accessibility"
                element={<LazyPublic><AccessibilityStatementPage /></LazyPublic>}
              />
              <Route path="*" element={<LazyPublic><NotFoundPage /></LazyPublic>} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </CmsProvider>
  );
}

export default App;
