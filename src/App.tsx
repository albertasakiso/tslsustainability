import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { CmsProvider, useCms } from './context/CmsContext';
import { SiteLayout } from './components/layout/SiteLayout';
import { ToastProvider } from './components/ui';
import { registerTslWebMcpTools } from './lib/webmcp';

// Public Pages
import { HomePage } from './pages/public/HomePage';
import { AboutPage } from './pages/public/AboutPage';
import { ServicesPage } from './pages/public/ServicesPage';
import { ServiceDetailPage } from './pages/public/ServiceDetailPage';
import { EsgHubPage } from './pages/public/EsgHubPage';
import { AcademyPage } from './pages/public/AcademyPage';
import { ProgramDetailPage } from './pages/public/ProgramDetailPage';
import { EventsPage } from './pages/public/EventsPage';
import { EventDetailPage } from './pages/public/EventDetailPage';
import { NewsPage } from './pages/public/NewsPage';
import { ArticleDetailPage } from './pages/public/ArticleDetailPage';
import { GalleryPage } from './pages/public/GalleryPage';
import { CareersPage } from './pages/public/CareersPage';
import { ContactPage } from './pages/public/ContactPage';
import { VerifyCertificatePage } from './pages/public/VerifyCertificatePage';
import { PrivacyPolicyPage } from './pages/public/PrivacyPolicyPage';
import { CookiePolicyPage } from './pages/public/CookiePolicyPage';
import { TermsPage } from './pages/public/TermsPage';
import { AccessibilityStatementPage } from './pages/public/AccessibilityStatementPage';
import { NotFoundPage } from './pages/public/NotFoundPage';

// Lazy-loaded Enterprise Admin Dashboard (isolated bundle, bypasses MaintenanceGate)
const AdminRouter = lazy(() => import('./pages/admin/AdminRouter'));

function WebMcpBridge() {
  const navigate = useNavigate();
  const { openSearch } = useCms();

  useEffect(() => {
    const dispose = registerTslWebMcpTools({
      navigate: (path) => navigate(path),
      onSearch: (q) => openSearch(q),
    });
    return dispose;
  }, [navigate, openSearch]);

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

export function App() {
  return (
    <CmsProvider>
      <ToastProvider>
        <BrowserRouter>
          <WebMcpBridge />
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

            {/* Public Platform Routes */}
            <Route element={<SiteLayout />}>
              <Route path="/" element={<HomePage />} />
              <Route path="/home" element={<Navigate to="/" replace />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/services" element={<ServicesPage />} />
              <Route path="/services/:slug" element={<ServiceDetailPage />} />
              <Route path="/esg" element={<EsgHubPage />} />
              <Route path="/academy" element={<AcademyPage />} />
              <Route path="/academy/:slug" element={<ProgramDetailPage />} />
              <Route path="/events" element={<EventsPage />} />
              <Route path="/events/payment-callback" element={<EventsPage />} />
              <Route path="/events/:slug" element={<EventDetailPage />} />
              <Route path="/insights" element={<NewsPage />} />
              <Route path="/insights/:slug" element={<ArticleDetailPage />} />
              <Route path="/news" element={<NewsPage />} />
              <Route path="/news/:slug" element={<ArticleDetailPage />} />
              <Route path="/blog" element={<Navigate to="/insights" replace />} />
              <Route path="/gallery" element={<GalleryPage />} />
              <Route path="/careers" element={<CareersPage />} />
              <Route path="/contact" element={<ContactPage />} />
              <Route path="/request" element={<Navigate to="/contact?tab=rfp" replace />} />
              <Route path="/register" element={<Navigate to="/events" replace />} />
              <Route path="/verify" element={<VerifyCertificatePage />} />
              <Route path="/verify/:code" element={<VerifyCertificatePage />} />
              <Route path="/privacy" element={<PrivacyPolicyPage />} />
              <Route path="/cookies" element={<CookiePolicyPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/accessibility" element={<AccessibilityStatementPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </CmsProvider>
  );
}

export default App;
