import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyA11yPreferences, loadA11yPreferences } from './lib/a11y';
import './styles/index.css';
import App from './App';

// Preload primary Homepage Hero LCP image at tick 0 on '/' and '/home' only
// so downloads start in parallel with site_settings without unused preloads on inner routes.
if (
  typeof document !== 'undefined' &&
  typeof window !== 'undefined' &&
  (window.location.pathname === '/' || window.location.pathname === '/home')
) {
  const heroLcpUrl =
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp';
  if (!document.head.querySelector(`link[rel="preload"][href="${heroLcpUrl}"]`)) {
    const preloadLink = document.createElement('link');
    preloadLink.rel = 'preload';
    preloadLink.as = 'image';
    preloadLink.type = 'image/webp';
    preloadLink.setAttribute('fetchpriority', 'high');
    preloadLink.href = heroLcpUrl;
    document.head.appendChild(preloadLink);
  }
}

// Apply persisted accessibility display preferences before first React paint
applyA11yPreferences(loadA11yPreferences());

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found in document.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>
);
