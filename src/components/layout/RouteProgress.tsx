import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ROUTE_TITLE_EVENT } from '../../lib/seo';

/**
 * Subtle top route-transition progress indicator + accessible screen-reader route announcer.
 */
export function RouteProgress() {
  const location = useLocation();
  const [animKey, setAnimKey] = useState(0);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    setAnimKey((k) => k + 1);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handler = (event: Event) => {
      const title = (event as CustomEvent<{ title?: string }>).detail?.title;
      if (title) {
        setAnnouncement(`Navigated to ${title}`);
      }
    };
    window.addEventListener(ROUTE_TITLE_EVENT, handler);
    return () => window.removeEventListener(ROUTE_TITLE_EVENT, handler);
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-x-0 top-0 z-[var(--z-skip)] h-0.5 overflow-hidden"
      >
        {animKey > 0 ? (
          <div key={animKey} className="tsl-route-bar h-full w-full bg-[#B45309]" />
        ) : null}
      </div>

      {/* Screen-reader route-change title announcement */}
      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {announcement}
      </div>
    </>
  );
}
