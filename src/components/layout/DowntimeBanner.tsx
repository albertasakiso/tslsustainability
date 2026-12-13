import { AlertTriangle, X } from 'lucide-react';
import { useState } from 'react';
import { useCms } from '../../context/CmsContext';

export function DowntimeBanner() {
  const { settings } = useCms();
  const [dismissed, setDismissed] = useState(false);

  if (!settings.downtime_banner_active || !settings.downtime_banner_text || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-amber-300 bg-amber-50 text-amber-950"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 text-sm sm:px-6 lg:px-8">
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={1.75} aria-hidden="true" />
          <p className="font-medium">{settings.downtime_banner_text}</p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss maintenance notice"
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-amber-900 transition-colors hover:bg-amber-200/70"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
