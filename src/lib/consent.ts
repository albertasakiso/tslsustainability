/**
 * Enterprise Cookie & Browser Storage Consent Manager for TSL Sustainability.
 * Complies with Ghana Data Protection Act, 2012 (Act 843) and honors
 * Global Privacy Control (GPC) and Do Not Track (DNT) signals.
 *
 * First-party cookie: `tsl_consent` (SameSite=Lax; Path=/; Max-Age=15552000; Secure on HTTPS)
 * Local storage mirror: `tsl_cookie_consent_v1`
 *
 * Categories:
 *  - necessary: Always true (security, auth session, accessibility, consent receipt)
 *  - preferences: Optional UI convenience settings (table density, saved filters)
 *  - analytics: Aggregate non-personal campaign telemetry (`track_ad_event`)
 *  - external_media: Optional third-party embeds (OpenStreetMap, YouTube, promo cards)
 *    (`marketing` is kept as a synchronized alias for backward compatibility)
 */

export const CONSENT_COOKIE_NAME = 'tsl_consent';
export const CONSENT_STORAGE_KEY = 'tsl_cookie_consent_v1';
export const CONSENT_POLICY_VERSION = '2026-12-v2';
const CONSENT_COOKIE_MAX_AGE_SECONDS = 15552000; // 180 days

export const CONSENT_EVENTS = {
  CHANGED: 'tsl:consent:changed',
  OPEN_PREFERENCES: 'tsl:consent:open-preferences',
} as const;

export interface ConsentCategories {
  necessary: true;
  preferences: boolean;
  analytics: boolean;
  external_media: boolean;
  /** Backward-compatible alias synchronized with `external_media` */
  marketing: boolean;
}

export interface ConsentRecord {
  anonymousId: string;
  receiptId: string;
  categories: ConsentCategories;
  policyVersion: string;
  decided: boolean;
  decidedAt: string;
  updatedAt: string;
  gpcDetected: boolean;
}

export function detectGpcSignal(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {
    globalPrivacyControl?: boolean;
    msDoNotTrack?: string;
  };
  const win = window as Window & { doNotTrack?: string };
  return (
    nav.globalPrivacyControl === true ||
    nav.doNotTrack === '1' ||
    nav.msDoNotTrack === '1' ||
    win.doNotTrack === '1'
  );
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tsl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function writeConsentCookie(record: ConsentRecord): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const compact = JSON.stringify({
      v: record.policyVersion,
      r: record.receiptId,
      d: record.decided ? 1 : 0,
      p: record.categories.preferences ? 1 : 0,
      a: record.categories.analytics ? 1 : 0,
      e: record.categories.external_media ? 1 : 0,
      gpc: record.gpcDetected ? 1 : 0,
    });
    const secureFlag = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${CONSENT_COOKIE_NAME}=${encodeURIComponent(compact)}; Path=/; Max-Age=${CONSENT_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore restricted cookie contexts
  }
}

function readConsentCookie(): Partial<ConsentRecord> | null {
  if (typeof document === 'undefined') return null;
  try {
    const parts = document.cookie.split(';');
    const prefix = `${CONSENT_COOKIE_NAME}=`;
    const match = parts.map((p) => p.trim()).find((p) => p.startsWith(prefix));
    if (!match) return null;
    const raw = decodeURIComponent(match.slice(prefix.length));
    const parsed = JSON.parse(raw) as {
      v?: string;
      r?: string;
      d?: number;
      p?: number;
      a?: number;
      e?: number;
      gpc?: number;
    };
    if (!parsed || typeof parsed !== 'object') return null;
    const ext = Boolean(parsed.e);
    return {
      receiptId: typeof parsed.r === 'string' ? parsed.r : '',
      policyVersion: typeof parsed.v === 'string' ? parsed.v : CONSENT_POLICY_VERSION,
      decided: Boolean(parsed.d),
      gpcDetected: Boolean(parsed.gpc),
      categories: {
        necessary: true,
        preferences: Boolean(parsed.p),
        analytics: Boolean(parsed.a),
        external_media: ext,
        marketing: ext,
      },
    };
  } catch {
    return null;
  }
}

export function getDefaultConsent(): ConsentRecord {
  const gpc = detectGpcSignal();
  return {
    anonymousId: generateId(),
    receiptId: '',
    categories: {
      necessary: true,
      preferences: false,
      analytics: false,
      external_media: false,
      marketing: false,
    },
    policyVersion: CONSENT_POLICY_VERSION,
    decided: false,
    decidedAt: '',
    updatedAt: '',
    gpcDetected: gpc,
  };
}

export function getConsent(): ConsentRecord {
  if (typeof window === 'undefined') return getDefaultConsent();
  const gpc = detectGpcSignal();

  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConsentRecord> & {
        categories?: Partial<ConsentCategories>;
      };
      if (parsed && typeof parsed === 'object') {
        const externalMedia = Boolean(
          parsed.categories?.external_media ?? parsed.categories?.marketing
        );
        const decided = Boolean(parsed.decided);
        const updatedAt = typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '';
        const decidedAt =
          typeof parsed.decidedAt === 'string' && parsed.decidedAt
            ? parsed.decidedAt
            : updatedAt;

        const record: ConsentRecord = {
          anonymousId:
            typeof parsed.anonymousId === 'string' && parsed.anonymousId.length >= 6
              ? parsed.anonymousId
              : generateId(),
          receiptId:
            typeof parsed.receiptId === 'string' && parsed.receiptId.length >= 6
              ? parsed.receiptId
              : decided
                ? `rcpt-${(parsed.anonymousId || generateId()).slice(0, 12)}`
                : '',
          categories: {
            necessary: true,
            preferences: Boolean(parsed.categories?.preferences),
            analytics: Boolean(parsed.categories?.analytics),
            external_media: externalMedia,
            marketing: externalMedia,
          },
          policyVersion:
            typeof parsed.policyVersion === 'string'
              ? parsed.policyVersion
              : CONSENT_POLICY_VERSION,
          decided,
          decidedAt,
          updatedAt,
          gpcDetected: gpc || Boolean(parsed.gpcDetected),
        };

        // Ensure first-party HTTP-safe cookie is synchronized for decided users
        if (decided && !document.cookie.includes(`${CONSENT_COOKIE_NAME}=`)) {
          writeConsentCookie(record);
        }
        return record;
      }
    }
  } catch {
    // Fall through to cookie / default
  }

  const fromCookie = readConsentCookie();
  if (fromCookie && fromCookie.decided && fromCookie.categories) {
    return {
      anonymousId: generateId(),
      receiptId: fromCookie.receiptId || generateId(),
      categories: fromCookie.categories,
      policyVersion: fromCookie.policyVersion || CONSENT_POLICY_VERSION,
      decided: true,
      decidedAt: '',
      updatedAt: '',
      gpcDetected: gpc || Boolean(fromCookie.gpcDetected),
    };
  }

  return getDefaultConsent();
}

export function hasConsent(category: keyof ConsentCategories): boolean {
  if (category === 'necessary') return true;
  const record = getConsent();
  if (category === 'marketing' || category === 'external_media') {
    return record.decided && Boolean(record.categories.external_media || record.categories.marketing);
  }
  return record.decided && Boolean(record.categories[category]);
}

export function saveConsent(input: {
  preferences?: boolean;
  analytics: boolean;
  external_media?: boolean;
  marketing?: boolean;
}): ConsentRecord {
  const existing = getConsent();
  const nowIso = new Date().toISOString();
  const externalMedia = Boolean(input.external_media ?? input.marketing);
  const receiptId = generateId();
  const gpc = detectGpcSignal();

  const next: ConsentRecord = {
    anonymousId: existing.anonymousId || generateId(),
    receiptId,
    categories: {
      necessary: true,
      preferences: Boolean(input.preferences),
      analytics: Boolean(input.analytics),
      external_media: externalMedia,
      marketing: externalMedia,
    },
    policyVersion: CONSENT_POLICY_VERSION,
    decided: true,
    decidedAt: nowIso,
    updatedAt: nowIso,
    gpcDetected: gpc,
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / private-browsing blocks
    }
    writeConsentCookie(next);
    window.dispatchEvent(new CustomEvent<ConsentRecord>(CONSENT_EVENTS.CHANGED, { detail: next }));

    // Best-effort Act 843 compliance audit record to /api/consent (never blocks UI)
    void fetch('/api/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'cookie_consent',
        anonymous_id: next.anonymousId,
        categories: {
          ...next.categories,
          receipt_id: next.receiptId,
          gpc_detected: next.gpcDetected,
        },
        policy_version: next.policyVersion,
      }),
    }).catch(() => undefined);
  }

  return next;
}

/**
 * Withdraws all non-essential consent categories, purges non-essential local caches,
 * updates the first-party `tsl_consent` cookie, and logs a fresh Act 843 receipt.
 */
export function withdrawNonEssentialConsent(): ConsentRecord {
  if (typeof window !== 'undefined') {
    try {
      window.sessionStorage.removeItem('tsl_dismissed_ads');
    } catch {
      // ignore
    }
  }
  return saveConsent({
    preferences: false,
    analytics: false,
    external_media: false,
    marketing: false,
  });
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
