import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { applyA11yPreferences, loadA11yPreferences } from './lib/a11y';
import './styles/index.css';
import App from './App';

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
