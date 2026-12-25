import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useCms } from '../../context/CmsContext';
import { subscribeConsent } from '../../lib/consent';
import {
  initWebVitalsObserver,
  installCtaDelegation,
  trackPageView,
} from '../../lib/telemetry';
import { AccessibilityPanel } from './AccessibilityPanel';
import { BackToTop } from './BackToTop';
import { CookieConsent } from './CookieConsent';
import { DowntimeBanner } from './DowntimeBanner';
import { Footer } from './Footer';
import { MaintenanceGate } from './MaintenanceGate';
import { Navbar } from './Navbar';
import { RouteProgress } from './RouteProgress';

// Lazy-loaded heavy interactive modals & campaign engine (keeps non-LCP bundles off initial Home load)
const AdCampaignEngine = lazy(() =>
  import('../ads/AdCampaignEngine').then((m) => ({ default: m.AdCampaignEngine }))
);
const SearchModal = lazy(() =>
  import('./SearchModal').then((m) => ({ default: m.SearchModal }))
);
const EventRegistrationModal = lazy(() =>
  import('../events/EventRegistrationModal').then((m) => ({
    default: m.EventRegistrationModal,
  }))
);

export function SiteLayout() {
  const {
    settings,
    settingsReady,
    ads,
    ensurePublicCatalogLoaded,
    searchOpen,
    openSearch,
    closeSearch,
    activeRegistrationEvent,
    closeEventRegistration,
  } = useCms();
  const isMaintenanceBlocked = settings.maintenance_mode || !settingsReady;
  const [searchMounted, setSearchMounted] = useState(false);
  const location = useLocation();
  const lastTrackedPathRef = useRef<string | null>(null);

  // Hydrate full CMS catalog if user navigated into main layout after starting on standalone /checkin
  useEffect(() => {
    void ensurePublicCatalogLoaded();
  }, [ensurePublicCatalogLoaded]);

  // Initialize anonymous Core Web Vitals & delegated `[data-cta]` tracking once live site is active
  useEffect(() => {
    if (isMaintenanceBlocked) return;
    const stopVitals = initWebVitalsObserver();
    const stopCtas = installCtaDelegation();
    return () => {
      stopVitals();
      stopCtas();
    };
  }, [isMaintenanceBlocked]);

  // Consent-aware SPA page_view tracking (re-checks if user grants analytics consent mid-visit)
  useEffect(() => {
    if (isMaintenanceBlocked) return;
    trackPageView(location.pathname);
    lastTrackedPathRef.current = location.pathname;
  }, [location.pathname, isMaintenanceBlocked]);

  useEffect(() => {
    return subscribeConsent((record) => {
      if (record.decided && record.categories.analytics && lastTrackedPathRef.current) {
        trackPageView(lastTrackedPathRef.current);
      }
    });
  }, []);

  // Mount SearchModal chunk lazily on first open
  useEffect(() => {
    if (searchOpen && !searchMounted) {
      setSearchMounted(true);
    }
  }, [searchOpen, searchMounted]);

  // Global Cmd/Ctrl + K shortcut works immediately even before SearchModal chunk loads
  useEffect(() => {
    if (isMaintenanceBlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (searchOpen) {
          closeSearch();
        } else {
          openSearch('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, openSearch, closeSearch, isMaintenanceBlocked]);

  // Scroll to top & route focus to main heading after SPA navigation (Modern Web Guidance)
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    const timer = window.setTimeout(() => {
      const heading = document.getElementById('main-content');
      if (heading && location.pathname !== '/') {
        heading.focus({ preventScroll: true });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  return (
    <MaintenanceGate>
      <div className="flex min-h-dvh flex-col overflow-x-clip bg-[var(--surface-page)] text-slate-900">
        {/* Scroll sentinel for BackToTop IntersectionObserver */}
        <div
          id="tsl-scroll-sentinel"
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 h-[420px] w-px"
        />

        <RouteProgress />

        <a href="#main-content" className="skip-link visually-hidden">
          Skip to main content
        </a>

        <DowntimeBanner />
        <Navbar />

        <main className="flex-1">
          <Outlet />
        </main>

        <Footer />

        {/* Global Floating Utilities */}
        <BackToTop />
        <AccessibilityPanel />
        <CookieConsent />

        {/* Floating / Overlay Advertising Placements (lazy-loaded, zero-CLS non-shifting overlays) */}
        {!isMaintenanceBlocked && ads.length > 0 ? (
          <Suspense fallback={null}>
            <AdCampaignEngine placement="announcement_bar" />
            <AdCampaignEngine placement="slide_in_card" />
            <AdCampaignEngine placement="modal_offer" />
          </Suspense>
        ) : null}

        {/* Global Search Modal (lazy-loaded on first open) */}
        {searchMounted ? (
          <Suspense fallback={null}>
            <SearchModal />
          </Suspense>
        ) : null}

        {/* Global Event Registration & QR Ticket Modal (lazy-loaded on first open) */}
        {activeRegistrationEvent ? (
          <Suspense fallback={null}>
            <EventRegistrationModal
              event={activeRegistrationEvent}
              onClose={closeEventRegistration}
            />
          </Suspense>
        ) : null}
      </div>
    </MaintenanceGate>
  );
}
