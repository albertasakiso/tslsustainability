import { useEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { prefersReducedMotion } from '../../lib/a11y';
import { getConsent, subscribeConsent } from '../../lib/consent';

/**
 * Scroll-position-aware BackToTop button following Modern Web Guidance:
 * - Appears via IntersectionObserver on a top sentinel (safe across Chrome, Firefox, Safari)
 * - Smooth scrolls unless `prefers-reduced-motion` or Accessibility Panel reduced motion is enabled
 * - Manages focus safely if hidden while focused (`focusout` / `scrollToTop` moves focus to #main-content)
 * - Dynamically clears any active fixed bottom announcement bar or cookie consent banner
 */
export function BackToTop() {
  const [visible, setVisible] = useState(false);
  const [consentDecided, setConsentDecided] = useState(() => getConsent().decided);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => subscribeConsent((next) => setConsentDecided(next.decided)), []);

  useEffect(() => {
    const sentinel = document.getElementById('tsl-scroll-sentinel');
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (entry) {
            setVisible(!entry.isIntersecting);
          }
        },
        { threshold: 0 }
      );
      observer.observe(sentinel);
      return () => observer.disconnect();
    }

    const onScroll = () => setVisible(window.scrollY > 420);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Avoid trapping focus on a hidden control when user scrolls back up via keyboard
  useEffect(() => {
    if (!visible && document.activeElement === buttonRef.current) {
      document.getElementById('main-content')?.focus({ preventScroll: true });
    }
  }, [visible]);

  function handleBackToTop() {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
    const mainHeading = document.getElementById('main-content');
    if (mainHeading) {
      mainHeading.focus({ preventScroll: true });
    }
  }

  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={handleBackToTop}
      aria-label="Back to top"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      style={
        consentDecided
          ? { bottom: 'calc(var(--tsl-bottom-bar-height, 0px) + 1rem)' }
          : undefined
      }
      className={`tsl-back-to-top no-print fixed right-4 z-[var(--z-floating)] inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white text-[#024526] shadow-[var(--shadow-md)] transition-[opacity,background-color,color,bottom] motion-safe:transition-[opacity,transform,background-color,color,bottom] duration-200 hover:border-[#0C6460] hover:bg-[#0C6460] hover:text-white ${
        consentDecided ? '' : 'bottom-44 sm:bottom-32 lg:bottom-28'
      } ${
        visible
          ? 'pointer-events-auto translate-y-0 opacity-100'
          : 'pointer-events-none opacity-0 motion-safe:translate-y-3'
      }`}
    >
      <ArrowUp className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}
