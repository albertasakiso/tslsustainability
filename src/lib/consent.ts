/**
 * Cookie & local storage consent state manager for TSL Sustainability.
 * Complies with Ghana Data Protection Act, 2012 (Act 843).
 *
 * Storage key: `tsl_cookie_consent_v1`
 * Categories:
 *  - necessary: Always true (Supabase auth session, accessibility settings, form state)
 *  - analytics: Controls ad campaign impression/click telemetry (`track_ad_event`)
 *  - marketing: Controls optional embedded media (e.g. third-party maps) and promotional cards
 */

export const CONSENT_STORAGE_KEY = 'tsl_cookie_consent_v1';
export const CONSENT_POLICY_VERSION = '2026-12';

export const CONSENT_EVENTS = {
  CHANGED: 'tsl:consent:changed',
  OPEN_PREFERENCES: 'tsl:consent:open-preferences',
} as const;

export interface ConsentCategories {
  necessary: true;
  analytics: boolean;
  marketing: boolean;
}

export interface ConsentRecord {
  anonymousId: string;
  categories: ConsentCategories;
  policyVersion: string;
  decided: boolean;
  updatedAt: string;
}

function generateAnonymousId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tsl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getDefaultConsent(): ConsentRecord {
  return {
    anonymousId: generateAnonymousId(),
    categories: {
      necessary: true,
      analytics: false,
      marketing: false,
    },
    policyVersion: CONSENT_POLICY_VERSION,
    decided: false,
    updatedAt: '',
  };
}

export function getConsent(): ConsentRecord {
  if (typeof window === 'undefined') return getDefaultConsent();
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return getDefaultConsent();
    const parsed = JSON.parse(raw) as Partial<ConsentRecord>;
    if (!parsed || typeof parsed !== 'object') return getDefaultConsent();

    return {
      anonymousId:
        typeof parsed.anonymousId === 'string' && parsed.anonymousId.length >= 6
          ? parsed.anonymousId
          : generateAnonymousId(),
      categories: {
        necessary: true,
        analytics: Boolean(parsed.categories?.analytics),
        marketing: Boolean(parsed.categories?.marketing),
      },
      policyVersion:
        typeof parsed.policyVersion === 'string' ? parsed.policyVersion : CONSENT_POLICY_VERSION,
      decided: Boolean(parsed.decided),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return getDefaultConsent();
  }
}

export function hasConsent(category: keyof ConsentCategories): boolean {
  if (category === 'necessary') return true;
  const record = getConsent();
  return record.decided && Boolean(record.categories[category]);
}

export function saveConsent(input: { analytics: boolean; marketing: boolean }): ConsentRecord {
  const existing = getConsent();
  const next: ConsentRecord = {
    anonymousId: existing.anonymousId || generateAnonymousId(),
    categories: {
      necessary: true,
      analytics: Boolean(input.analytics),
      marketing: Boolean(input.marketing),
    },
    policyVersion: CONSENT_POLICY_VERSION,
    decided: true,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / private-browsing blocks
    }
    window.dispatchEvent(new CustomEvent<ConsentRecord>(CONSENT_EVENTS.CHANGED, { detail: next }));

    // Best-effort audit record to /api/consent (never blocks UI)
    void fetch('/api/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'cookie_consent',
        anonymous_id: next.anonymousId,
        categories: next.categories,
        policy_version: next.policyVersion,
      }),
    }).catch(() => undefined);
  }

  return next;
}

export function subscribeConsent(listener: (record: ConsentRecord) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const custom = event as CustomEvent<ConsentRecord>;
    listener(custom.detail ?? getConsent());
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === CONSENT_STORAGE_KEY) {
      listener(getConsent());
    }
  };
  window.addEventListener(CONSENT_EVENTS.CHANGED, handler);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CONSENT_EVENTS.CHANGED, handler);
    window.removeEventListener('storage', onStorage);
  };
}

export function openCookiePreferences(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(CONSENT_EVENTS.OPEN_PREFERENCES));
}
