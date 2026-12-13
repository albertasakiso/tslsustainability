/**
 * User accessibility preferences persistence & HTML attribute synchronization.
 * Storage key: `tsl_a11y_prefs_v1` (Strictly necessary preference storage).
 */

export const A11Y_STORAGE_KEY = 'tsl_a11y_prefs_v1';
export const A11Y_CHANGE_EVENT = 'tsl:a11y:changed';

export type A11yTextSize = 'default' | 'lg' | 'xl';

export interface A11yPreferences {
  textSize: A11yTextSize;
  highContrast: boolean;
  underlineLinks: boolean;
  reducedMotion: boolean;
  readableSpacing: boolean;
}

export const DEFAULT_A11Y_PREFS: A11yPreferences = {
  textSize: 'default',
  highContrast: false,
  underlineLinks: false,
  reducedMotion: false,
  readableSpacing: false,
};

export function loadA11yPreferences(): A11yPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_A11Y_PREFS };
  try {
    const raw = window.localStorage.getItem(A11Y_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_A11Y_PREFS };
    const parsed = JSON.parse(raw) as Partial<A11yPreferences>;
    const textSize: A11yTextSize =
      parsed.textSize === 'lg' || parsed.textSize === 'xl' ? parsed.textSize : 'default';
    return {
      textSize,
      highContrast: Boolean(parsed.highContrast),
      underlineLinks: Boolean(parsed.underlineLinks),
      reducedMotion: Boolean(parsed.reducedMotion),
      readableSpacing: Boolean(parsed.readableSpacing),
    };
  } catch {
    return { ...DEFAULT_A11Y_PREFS };
  }
}

export function applyA11yPreferences(prefs: A11yPreferences): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  if (prefs.textSize === 'default') {
    root.removeAttribute('data-a11y-text');
  } else {
    root.setAttribute('data-a11y-text', prefs.textSize);
  }

  if (prefs.highContrast) {
    root.setAttribute('data-a11y-contrast', 'high');
  } else {
    root.removeAttribute('data-a11y-contrast');
  }

  if (prefs.underlineLinks) {
    root.setAttribute('data-a11y-underline', 'true');
  } else {
    root.removeAttribute('data-a11y-underline');
  }

  if (prefs.reducedMotion) {
    root.setAttribute('data-a11y-motion', 'reduce');
  } else {
    root.removeAttribute('data-a11y-motion');
  }

  if (prefs.readableSpacing) {
    root.setAttribute('data-a11y-spacing', 'true');
  } else {
    root.removeAttribute('data-a11y-spacing');
  }
}

export function saveA11yPreferences(prefs: A11yPreferences): A11yPreferences {
  applyA11yPreferences(prefs);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage blocks
    }
    window.dispatchEvent(new CustomEvent<A11yPreferences>(A11Y_CHANGE_EVENT, { detail: prefs }));
  }
  return prefs;
}

export function resetA11yPreferences(): A11yPreferences {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(A11Y_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return saveA11yPreferences({ ...DEFAULT_A11Y_PREFS });
}

export function subscribeA11yPreferences(listener: (prefs: A11yPreferences) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onChange = (event: Event) => {
    const custom = event as CustomEvent<A11yPreferences>;
    listener(custom.detail ?? loadA11yPreferences());
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === A11Y_STORAGE_KEY) {
      const next = loadA11yPreferences();
      applyA11yPreferences(next);
      listener(next);
    }
  };
  window.addEventListener(A11Y_CHANGE_EVENT, onChange);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(A11Y_CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onStorage);
  };
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  if (document.documentElement.getAttribute('data-a11y-motion') === 'reduce') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}
