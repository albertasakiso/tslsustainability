import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Accessibility, RotateCcw, X } from 'lucide-react';
import {
  loadA11yPreferences,
  resetA11yPreferences,
  saveA11yPreferences,
  subscribeA11yPreferences,
  type A11yPreferences,
  type A11yTextSize,
} from '../../lib/a11y';
import { getConsent, subscribeConsent } from '../../lib/consent';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { Button } from '../ui';

const TEXT_SIZE_OPTIONS: { id: A11yTextSize; label: string; sample: string }[] = [
  { id: 'default', label: 'Standard (100%)', sample: 'Aa' },
  { id: 'lg', label: 'Large (112%)', sample: 'Aa' },
  { id: 'xl', label: 'Extra Large (125%)', sample: 'Aa' },
];

export function AccessibilityPanel() {
  const [open, setOpen] = useState(false);
  const [prefs, setPrefs] = useState<A11yPreferences>(() => loadA11yPreferences());
  const [consentDecided, setConsentDecided] = useState(() => getConsent().decided);
  const [statusMessage, setStatusMessage] = useState('');

  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const contrastId = useId();
  const underlineId = useId();
  const motionId = useId();
  const spacingId = useId();

  useModalDialog(dialogRef, open, () => setOpen(false), { lightDismiss: true });

  useEffect(() => {
    const unsubA11y = subscribeA11yPreferences((next) => setPrefs(next));
    const unsubConsent = subscribeConsent((next) => setConsentDecided(next.decided));
    return () => {
      unsubA11y();
      unsubConsent();
    };
  }, []);

  function updatePref<K extends keyof A11yPreferences>(
    key: K,
    value: A11yPreferences[K],
    announcement: string
  ) {
    const next = saveA11yPreferences({ ...prefs, [key]: value });
    setPrefs(next);
    setStatusMessage(announcement);
  }

  function handleReset() {
    const next = resetA11yPreferences();
    setPrefs(next);
    setStatusMessage('Accessibility display settings reset to defaults.');
  }

  const activeCount =
    (prefs.textSize !== 'default' ? 1 : 0) +
    (prefs.highContrast ? 1 : 0) +
    (prefs.underlineLinks ? 1 : 0) +
    (prefs.reducedMotion ? 1 : 0) +
    (prefs.readableSpacing ? 1 : 0);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open accessibility display settings"
        aria-haspopup="dialog"
        style={
          consentDecided
            ? { bottom: 'calc(var(--tsl-bottom-bar-height, 0px) + 1rem)' }
            : undefined
        }
        className={`no-print fixed left-4 z-[var(--z-floating)] inline-flex h-11 items-center gap-2 rounded-full border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#024526] shadow-[var(--shadow-md)] transition-[background-color,border-color,bottom] duration-200 hover:border-[#0C6460] hover:bg-[#EFFDFC] ${
          consentDecided ? '' : 'bottom-44 sm:bottom-32 lg:bottom-28'
        }`}
      >
        <Accessibility className="h-5 w-5 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
        <span className="hidden sm:inline">Accessibility</span>
        {activeCount > 0 ? (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0C6460] px-1 text-[11px] font-bold text-white tabular-nums">
            {activeCount}
          </span>
        ) : null}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby={headingId}
        className="w-full max-w-lg p-0"
        {...getClosedByProps('any')}
      >
        <div className="flex max-h-[90dvh] flex-col bg-white">
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 bg-[#024526] px-6 py-5 text-white">
            <div>
              <p className="text-xs font-semibold tracking-[0.12em] text-emerald-200 uppercase">
                WCAG 2.2 AA Display Controls
              </p>
              <h2 id={headingId} className="mt-1 text-lg font-bold">
                Accessibility Settings
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close accessibility settings"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-emerald-100 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-5 overflow-y-auto p-6">
            <div aria-live="polite" className="visually-hidden">
              {statusMessage}
            </div>

            {/* Text Size Steps */}
            <fieldset>
              <legend className="text-sm font-bold text-slate-900">Text Size</legend>
              <p className="mt-1 text-xs text-slate-600">
                Scales interface and reading typography smoothly while preserving layout reflow.
              </p>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {TEXT_SIZE_OPTIONS.map((opt) => {
                  const selected = prefs.textSize === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() =>
                        updatePref('textSize', opt.id, `Text size set to ${opt.label}.`)
                      }
                      className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={
                          opt.id === 'xl'
                            ? 'text-lg font-bold'
                            : opt.id === 'lg'
                              ? 'text-base font-bold'
                              : 'text-sm font-bold'
                        }
                      >
                        {opt.sample}
                      </span>
                      <span className="mt-0.5">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Toggle Preferences */}
            <div className="space-y-3">
              <label
                htmlFor={contrastId}
                className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5 transition-colors hover:bg-slate-50"
              >
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    High Contrast Mode
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Maximizes foreground ink darkness and strengthens card and input borders.
                  </span>
                </div>
                <input
                  id={contrastId}
                  type="checkbox"
                  checked={prefs.highContrast}
                  onChange={(e) =>
                    updatePref(
                      'highContrast',
                      e.target.checked,
                      e.target.checked ? 'High contrast mode enabled.' : 'High contrast mode disabled.'
                    )
                  }
                  className="mt-1 h-5 w-5 shrink-0"
                />
              </label>

              <label
                htmlFor={underlineId}
                className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5 transition-colors hover:bg-slate-50"
              >
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Always Underline Links
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Makes all navigation and body links distinguishable without relying on colour.
                  </span>
                </div>
                <input
                  id={underlineId}
                  type="checkbox"
                  checked={prefs.underlineLinks}
                  onChange={(e) =>
                    updatePref(
                      'underlineLinks',
                      e.target.checked,
                      e.target.checked ? 'Link underlines enabled.' : 'Link underlines disabled.'
                    )
                  }
                  className="mt-1 h-5 w-5 shrink-0"
                />
              </label>

              <label
                htmlFor={spacingId}
                className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5 transition-colors hover:bg-slate-50"
              >
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Readable Text Spacing
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Increases line height, letter spacing, and word spacing for easier scanning.
                  </span>
                </div>
                <input
                  id={spacingId}
                  type="checkbox"
                  checked={prefs.readableSpacing}
                  onChange={(e) =>
                    updatePref(
                      'readableSpacing',
                      e.target.checked,
                      e.target.checked ? 'Readable text spacing enabled.' : 'Standard text spacing restored.'
                    )
                  }
                  className="mt-1 h-5 w-5 shrink-0"
                />
              </label>

              <label
                htmlFor={motionId}
                className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5 transition-colors hover:bg-slate-50"
              >
                <div>
                  <span className="block text-sm font-semibold text-slate-900">
                    Reduce Motion
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-600">
                    Disables smooth scrolling, pulse placeholders, and view transitions.
                  </span>
                </div>
                <input
                  id={motionId}
                  type="checkbox"
                  checked={prefs.reducedMotion}
                  onChange={(e) =>
                    updatePref(
                      'reducedMotion',
                      e.target.checked,
                      e.target.checked ? 'Reduced motion enabled.' : 'Standard motion restored.'
                    )
                  }
                  className="mt-1 h-5 w-5 shrink-0"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
              <Link
                to="/accessibility"
                onClick={() => setOpen(false)}
                className="text-xs font-semibold text-[#0C6460] underline underline-offset-2 hover:text-[#024526]"
              >
                Read Accessibility Statement
              </Link>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft={<RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
                  onClick={handleReset}
                >
                  Reset
                </Button>
                <Button variant="primary" size="sm" onClick={() => setOpen(false)}>
                  Done
                </Button>
              </div>
            </div>
          </div>
        </div>
      </dialog>
    </>
  );
}
