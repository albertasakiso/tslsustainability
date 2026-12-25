import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { CmsProvider, useCms } from './context/CmsContext';
import { SiteLayout } from './components/layout/SiteLayout';
import { ToastProvider } from './components/ui';

// Keep HomePage eager for instant initial LCP
import { HomePage } from './pages/public/HomePage';

// Lazy-loaded Public Pages (code-split to minimize root entry JS & TBT)
const AboutPage = lazy(() =>
  import('./pages/public/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const ServicesPage = lazy(() =>
  import('./pages/public/ServicesPage').then((m) => ({ default: m.ServicesPage }))
);
const ServiceDetailPage = lazy(() =>
  import('./pages/public/ServiceDetailPage').then((m) => ({ default: m.ServiceDetailPage }))
);
const EsgHubPage = lazy(() =>
  import('./pages/public/EsgHubPage').then((m) => ({ default: m.EsgHubPage }))
);
const AcademyPage = lazy(() =>
  import('./pages/public/AcademyPage').then((m) => ({ default: m.AcademyPage }))
);
const ProgramDetailPage = lazy(() =>
  import('./pages/public/ProgramDetailPage').then((m) => ({ default: m.ProgramDetailPage }))
);
const EventsPage = lazy(() =>
  import('./pages/public/EventsPage').then((m) => ({ default: m.EventsPage }))
);
const EventDetailPage = lazy(() =>
  import('./pages/public/EventDetailPage').then((m) => ({ default: m.EventDetailPage }))
);
const NewsPage = lazy(() =>
  import('./pages/public/NewsPage').then((m) => ({ default: m.NewsPage }))
);
const ArticleDetailPage = lazy(() =>
  import('./pages/public/ArticleDetailPage').then((m) => ({ default: m.ArticleDetailPage }))
);
const NewslettersPage = lazy(() =>
  import('./pages/public/NewslettersPage').then((m) => ({ default: m.NewslettersPage }))
);
const GalleryPage = lazy(() =>
  import('./pages/public/GalleryPage').then((m) => ({ default: m.GalleryPage }))
);
const CareersPage = lazy(() =>
  import('./pages/public/CareersPage').then((m) => ({ default: m.CareersPage }))
);
const ContactPage = lazy(() =>
  import('./pages/public/ContactPage').then((m) => ({ default: m.ContactPage }))
);
const VerifyCertificatePage = lazy(() =>
  import('./pages/public/VerifyCertificatePage').then((m) => ({
    default: m.VerifyCertificatePage,
  }))
);
const MyPassPortalPage = lazy(() =>
  import('./pages/public/MyPassPortalPage').then((m) => ({
    default: m.MyPassPortalPage,
  }))
);
const UnsubscribePage = lazy(() =>
  import('./pages/public/UnsubscribePage').then((m) => ({ default: m.UnsubscribePage }))
);
const VenueCheckInPage = lazy(() =>
  import('./pages/public/VenueCheckInPage').then((m) => ({ default: m.VenueCheckInPage }))
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/public/PrivacyPolicyPage').then((m) => ({ default: m.PrivacyPolicyPage }))
);
const CookiePolicyPage = lazy(() =>
  import('./pages/public/CookiePolicyPage').then((m) => ({ default: m.CookiePolicyPage }))
);
const TermsPage = lazy(() =>
  import('./pages/public/TermsPage').then((m) => ({ default: m.TermsPage }))
);
const AccessibilityStatementPage = lazy(() =>
  import('./pages/public/AccessibilityStatementPage').then((m) => ({
    default: m.AccessibilityStatementPage,
  }))
);
const NotFoundPage = lazy(() =>
  import('./pages/public/NotFoundPage').then((m) => ({ default: m.NotFoundPage }))
);

// Lazy-loaded Enterprise Admin Dashboard (isolated bundle, bypasses MaintenanceGate)
const AdminRouter = lazy(() => import('./pages/admin/AdminRouter'));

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
