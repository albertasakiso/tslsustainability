import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useCms } from '../../context/CmsContext';
import { AdCampaignEngine } from '../ads/AdCampaignEngine';
import { EventRegistrationModal } from '../events/EventRegistrationModal';
import { AccessibilityPanel } from './AccessibilityPanel';
import { BackToTop } from './BackToTop';
import { CookieConsent } from './CookieConsent';
import { DowntimeBanner } from './DowntimeBanner';
import { Footer } from './Footer';
import { MaintenanceGate } from './MaintenanceGate';
import { Navbar } from './Navbar';
import { RouteProgress } from './RouteProgress';
import { SearchModal } from './SearchModal';

export function SiteLayout() {
  const { activeRegistrationEvent, closeEventRegistration } = useCms();
  const location = useLocation();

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
        <AdCampaignEngine placement="announcement_bar" />
        <Navbar />

        <main className="flex-1">
          <Outlet />
        </main>

        <Footer />

        {/* Global Floating Utilities */}
        <BackToTop />
        <AccessibilityPanel />
        <CookieConsent />

        {/* Floating / Overlay Advertising Placements */}
        <AdCampaignEngine placement="slide_in_card" />
        <AdCampaignEngine placement="modal_offer" />

        {/* Global Search Modal */}
        <SearchModal />

        {/* Global Event Registration & QR Ticket Modal */}
        <EventRegistrationModal
          event={activeRegistrationEvent}
          onClose={closeEventRegistration}
        />
      </div>
    </MaintenanceGate>
  );
}
