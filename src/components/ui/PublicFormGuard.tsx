import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';

export type PublicFormType =
  | 'contact_inquiry'
  | 'academy_inquiry'
  | 'callback_request'
  | 'career_application'
  | 'newsletter_subscribe'
  | 'accessibility_feedback'
  | 'event_registration';

export type CaptchaMode = 'turnstile' | 'svg_math';

export interface PublicGuardPayload {
  honeypot: string;
  started_at: number;
  captcha_mode: CaptchaMode;
  turnstile_token: string;
  challenge_id: string;
  challenge_answer: string;
}

export interface PublicSubmitResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  code?: string;
  error?: string;
  retryAfterSeconds?: number;
  data?: T;
}

interface CaptchaApiResponse {
  ok?: boolean;
  mode?: CaptchaMode;
  require_captcha?: boolean;
  site_key?: string;
  challenge_id?: string;
  svg_data_uri?: string;
  prompt?: string;
  expires_in_seconds?: number;
  min_fill_ms?: number;
  error?: string;
}

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      size?: 'normal' | 'compact';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="challenges.cloudflare.com/turnstile/v0/api.js"]'
    );
    if (existing) {
      if (window.turnstile) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          turnstileScriptPromise = null;
          reject(new Error('Could not load Cloudflare Turnstile script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('Could not load Cloudflare Turnstile script.'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

export async function submitPublicForm<T = Record<string, unknown>>(
  formType: PublicFormType,
  data: Record<string, unknown>,
  guard: PublicGuardPayload
): Promise<PublicSubmitResult<T>> {
  try {
    const response = await fetch('/api/public-submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        form_type: formType,
        data,
        guard,
      }),
    });

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        ok: false,
        status: response.status,
        error:
          response.status === 404
            ? 'Public form endpoint is unavailable in this preview. Contact info@tslsustainability.com directly.'
            : `Unexpected server response (HTTP ${response.status}). Please retry shortly.`,
      };
    }

    const body = (await response.json()) as T & {
      ok?: boolean;
      code?: string;
      error?: string;
      retry_after_seconds?: number;
    };

    if (!response.ok || body.ok === false) {
      return {
        ok: false,
        status: response.status,
        code: body.code,
        error: body.error || `Submission could not be completed (HTTP ${response.status}).`,
        retryAfterSeconds: body.retry_after_seconds,
        data: body,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: body,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error: 'Network error while submitting your request. Check your connection and retry.',
    };
  }
}

export interface PublicFormGuardController {
  mode: CaptchaMode;
  requireCaptcha: boolean;
  siteKey: string | null;
  challengeId: string;
  svgDataUri: string;
  prompt: string;
  challengeAnswer: string;
  setChallengeAnswer: (val: string) => void;
  turnstileToken: string;
  setTurnstileToken: (val: string) => void;
  honeypot: string;
  setHoneypot: (val: string) => void;
  loading: boolean;
  loadError: string | null;
  turnstileResetTick: number;
  isReady: boolean;
  validateBeforeSubmit: () => string | null;
  getGuardPayload: () => PublicGuardPayload;
  resetChallenge: (keepTiming?: boolean) => Promise<void>;
  refreshChallenge: () => Promise<void>;
}

export function usePublicFormGuard(options?: { active?: boolean }): PublicFormGuardController {
  const active = options?.active ?? true;

  // Keep started_at anchored to mount (only reset after a completed submission)
  // so legitimate visitors opening a dialog or retrying a CAPTCHA never trip timing checks.
  const startedAtRef = useRef<number>(Date.now());
  const mountedRef = useRef(true);
  const fetchSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const [mode, setMode] = useState<CaptchaMode>('svg_math');
  const [requireCaptcha, setRequireCaptcha] = useState<boolean>(true);
  const [siteKey, setSiteKey] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState('');
  const [svgDataUri, setSvgDataUri] = useState('');
  const [prompt, setPrompt] = useState('');
  const [challengeAnswer, setChallengeAnswer] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [turnstileResetTick, setTurnstileResetTick] = useState(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      fetchSeqRef.current += 1;
      abortRef.current?.abort();
    };
  }, []);

  const fetchChallenge = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadError(null);
    setChallengeAnswer('');
    setTurnstileToken('');

    try {
      const response = await fetch('/api/captcha', {
        method: 'GET',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.includes('application/json')) {
        if (!mountedRef.current || seq !== fetchSeqRef.current) return;
        setLoadError('Unable to load security verification challenge. Click refresh to retry.');
        return;
      }

      const data = (await response.json()) as CaptchaApiResponse;
      if (!mountedRef.current || seq !== fetchSeqRef.current) return;

      if (data.ok === false) {
        setLoadError(data.error || 'Unable to load security verification challenge.');
        return;
      }

      const nextMode: CaptchaMode = data.mode === 'turnstile' && data.site_key ? 'turnstile' : 'svg_math';
      setMode(nextMode);
      setRequireCaptcha(data.require_captcha !== false);
      setSiteKey(data.site_key ?? null);
      setChallengeId(data.challenge_id ?? '');
      setSvgDataUri(data.svg_data_uri ?? '');
      setPrompt(data.prompt ?? 'Enter the numeric result shown in the verification image.');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!mountedRef.current || seq !== fetchSeqRef.current) return;
      setLoadError('Network issue loading security challenge. Click refresh to try again.');
    } finally {
      if (mountedRef.current && seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void fetchChallenge();
  }, [active, fetchChallenge]);

  const resetChallenge = useCallback(
    async (keepTiming = true) => {
      if (!keepTiming) {
        startedAtRef.current = Date.now();
        setHoneypot('');
      }
      setTurnstileResetTick((tick) => tick + 1);
      await fetchChallenge();
    },
    [fetchChallenge]
  );

  const refreshChallenge = useCallback(async () => {
    await resetChallenge(true);
  }, [resetChallenge]);

  const isReady = !requireCaptcha
    ? true
    : mode === 'turnstile'
      ? Boolean(turnstileToken.trim())
      : Boolean(challengeId && challengeAnswer.trim().length > 0);

  const validateBeforeSubmit = useCallback((): string | null => {
    if (!requireCaptcha) return null;
    if (loadError) {
      return 'Security verification could not load. Click Refresh Challenge and try again.';
    }
    if (mode === 'turnstile') {
      if (!turnstileToken.trim()) {
        return 'Complete the Cloudflare Turnstile security check before submitting.';
      }
      return null;
    }
    if (!challengeId) {
      return 'Security challenge is still loading. Wait a moment or click Refresh Challenge.';
    }
    if (!challengeAnswer.trim()) {
      return 'Enter the numeric answer for the security verification check.';
    }
    if (!/^-?\d+$/.test(challengeAnswer.trim())) {
      return 'Enter a whole number for the security verification check.';
    }
    return null;
  }, [requireCaptcha, loadError, mode, turnstileToken, challengeId, challengeAnswer]);

  const getGuardPayload = useCallback(
    (): PublicGuardPayload => ({
      honeypot,
      started_at: startedAtRef.current,
      captcha_mode: mode,
      turnstile_token: turnstileToken,
      challenge_id: challengeId,
      challenge_answer: challengeAnswer.trim(),
    }),
    [honeypot, mode, turnstileToken, challengeId, challengeAnswer]
  );

  return {
    mode,
    requireCaptcha,
    siteKey,
    challengeId,
    svgDataUri,
    prompt,
    challengeAnswer,
    setChallengeAnswer,
    turnstileToken,
    setTurnstileToken,
    honeypot,
    setHoneypot,
    loading,
    loadError,
    turnstileResetTick,
    isReady,
    validateBeforeSubmit,
    getGuardPayload,
    resetChallenge,
    refreshChallenge,
  };
}

export interface PublicFormGuardProps {
  guard: PublicFormGuardController;
  compact?: boolean;
  dark?: boolean;
  error?: string | null;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}

export function PublicFormGuard({
  guard,
  compact = false,
  dark = false,
  error,
  inputRef,
  className = '',
}: PublicFormGuardProps) {
  const id = useId();
  const turnstileContainerRef = useRef<HTMLDivElement>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);
  const [turnstileScriptError, setTurnstileScriptError] = useState<string | null>(null);

  useEffect(() => {
    if (!guard.requireCaptcha || guard.mode !== 'turnstile' || !guard.siteKey) return;
    let cancelled = false;
    setTurnstileScriptError(null);

    void loadTurnstileScript()
      .then(() => {
        if (cancelled || !turnstileContainerRef.current || !window.turnstile || !guard.siteKey) {
          return;
        }
        if (turnstileWidgetIdRef.current) {
          try {
            window.turnstile.remove(turnstileWidgetIdRef.current);
          } catch {
            // ignore cleanup errors
          }
          turnstileWidgetIdRef.current = null;
        }
        turnstileWidgetIdRef.current = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: guard.siteKey,
          theme: dark ? 'dark' : 'light',
          size: compact ? 'compact' : 'normal',
          callback: (token: string) => guard.setTurnstileToken(token),
          'expired-callback': () => guard.setTurnstileToken(''),
          'error-callback': () => {
            guard.setTurnstileToken('');
            setTurnstileScriptError('Security widget failed to verify. Click refresh to retry.');
          },
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setTurnstileScriptError(
            err instanceof Error ? err.message : 'Unable to initialize Turnstile verification.'
          );
        }
      });

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [
    guard.requireCaptcha,
    guard.mode,
    guard.siteKey,
    guard.turnstileResetTick,
    guard.setTurnstileToken,
    compact,
    dark,
  ]);

  const boxClass = dark
    ? 'rounded-xl border border-white/20 bg-white/[0.06] text-emerald-50'
    : 'rounded-xl border border-slate-200 bg-slate-50/90 text-slate-900';

  const displayError = error || guard.loadError || turnstileScriptError;

  return (
    <div className={className}>
      {/* Off-screen honeypot input for automated bot detection */}
      <div className="visually-hidden" aria-hidden="true">
        <label htmlFor={`${id}-hp`}>Company Website URL</label>
        <input
          id={`${id}-hp`}
          name="company_website_url"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={guard.honeypot}
          onChange={(e) => guard.setHoneypot(e.target.value)}
        />
      </div>

      {!guard.requireCaptcha ? null : (
        <div
          className={`${boxClass} ${compact ? 'p-3' : 'p-4'} space-y-2.5`}
          role="group"
          aria-labelledby={`${id}-legend`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${dark ? 'text-emerald-300' : 'text-[#0C6460]'}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span
                id={`${id}-legend`}
                className={`text-xs font-bold tracking-wide uppercase ${
                  dark ? 'text-emerald-100' : 'text-[#024526]'
                }`}
              >
                Security Verification
              </span>
            </div>

            <button
              type="button"
              disabled={guard.loading}
              onClick={() => void guard.refreshChallenge()}
              aria-label="Refresh security verification challenge"
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 ${
                dark
                  ? 'border-white/25 bg-white/10 text-white hover:bg-white/20 focus-visible:ring-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 focus-visible:ring-[#0C6460]'
              }`}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${guard.loading ? 'motion-safe:animate-spin' : ''}`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">New Challenge</span>
            </button>
          </div>

          {guard.mode === 'turnstile' && guard.siteKey ? (
            <div className="min-h-[65px] py-1">
              <div ref={turnstileContainerRef} />
            </div>
          ) : (
            <div
              className={`flex flex-col gap-3 ${
                compact ? 'sm:flex-row sm:items-center' : 'sm:flex-row sm:items-end'
              }`}
            >
              <div className="shrink-0">
                {guard.loading && !guard.svgDataUri ? (
                  <div
                    className={`flex h-[52px] w-[180px] items-center justify-center gap-2 rounded-lg border text-xs ${
                      dark
                        ? 'border-white/20 bg-white/10 text-emerald-100'
                        : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    <Loader2
                      className="h-4 w-4 motion-safe:animate-spin"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Loading…</span>
                  </div>
                ) : guard.svgDataUri ? (
                  <img
                    src={guard.svgDataUri}
                    alt={guard.prompt || 'Arithmetic security verification image'}
                    width={180}
                    height={52}
                    className="h-[52px] w-auto rounded-lg border border-slate-300 bg-white select-none"
                  />
                ) : null}
              </div>

              <div className="min-w-0 flex-1">
                <label
                  htmlFor={`${id}-ans`}
                  className={`block text-xs font-semibold ${
                    dark ? 'text-emerald-100' : 'text-slate-800'
                  }`}
                >
                  Enter the numeric result <span className={dark ? 'text-amber-300' : 'text-rose-700'}>*</span>
                </label>
                <input
                  ref={inputRef}
                  id={`${id}-ans`}
                  name="captcha_answer"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  required
                  aria-required="true"
                  aria-invalid={Boolean(displayError)}
                  aria-describedby={displayError ? `${id}-err` : `${id}-hint`}
                  value={guard.challengeAnswer}
                  onChange={(e) => guard.setChallengeAnswer(e.target.value)}
                  placeholder="Type answer…"
                  className={`mt-1 w-full min-h-[44px] rounded-lg border px-3 py-2 text-sm tabular-nums focus-visible:outline-none focus-visible:ring-2 ${
                    dark
                      ? 'border-white/30 bg-white text-slate-900 placeholder:text-slate-500 focus-visible:ring-amber-300'
                      : displayError
                        ? 'border-rose-600 bg-rose-50/40 text-slate-900 focus-visible:ring-rose-600'
                        : 'border-slate-300 bg-white text-slate-900 focus-visible:ring-[#0C6460]'
                  }`}
                />
                <p
                  id={`${id}-hint`}
                  className={`mt-1 text-[11px] ${dark ? 'text-emerald-200/85' : 'text-slate-600'}`}
                >
                  Single-use verification protects TSL Sustainability desks from automated spam.
                </p>
              </div>
            </div>
          )}

          {displayError ? (
            <p
              id={`${id}-err`}
              role="alert"
              className={`flex items-start gap-1.5 text-xs font-medium ${
                dark ? 'text-rose-200' : 'text-rose-700'
              }`}
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{displayError}</span>
            </p>
          ) : null}
        </div>
      )}
    </div>
  );
}
