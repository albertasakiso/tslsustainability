import { useEffect, useState } from 'react';
import { ExternalLink, EyeOff, Map, MapPin, ShieldCheck } from 'lucide-react';
import {
  hasConsent,
  openCookiePreferences,
  subscribeConsent,
} from '../../../lib/consent';
import { Button } from '../../ui';

interface ContactMapCardProps {
  address: string;
}

// Teshie-Nungua Estates, Accra, Ghana bounding box for OpenStreetMap embed
const OSM_EMBED_URL =
  'https://www.openstreetmap.org/export/embed.html?bbox=-0.1210%2C5.5800%2C-0.0910%2C5.6030&layer=mapnik&marker=5.5915%2C-0.1060';

export function ContactMapCard({ address }: ContactMapCardProps) {
  const [mapLoaded, setMapLoaded] = useState(false);
  const [externalMediaConsent, setExternalMediaConsent] = useState<boolean>(() =>
    hasConsent('external_media')
  );

  // Respect live cookie preference changes; if external media consent is turned off, unload map
  useEffect(() => {
    return subscribeConsent((record) => {
      const allowed = record.decided && (record.categories.external_media || record.categories.marketing);
      setExternalMediaConsent(allowed);
      if (record.decided && !allowed) {
        setMapLoaded(false);
      }
    });
  }, []);

  const externalDirectionsUrl = `https://www.openstreetmap.org/search?query=${encodeURIComponent(
    address
  )}`;

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[var(--shadow-xs)]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
        <div className="flex min-w-0 items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
          <h3 className="truncate text-sm font-bold text-slate-900">Accra Office Location Map</h3>
        </div>
        {mapLoaded ? (
          <button
            type="button"
            onClick={() => setMapLoaded(false)}
            className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-[#0C6460] hover:text-[#0C6460]"
          >
            <EyeOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Hide Map
          </button>
        ) : null}
      </div>

      {mapLoaded ? (
        <div>
          <div className="relative aspect-[16/10] w-full bg-slate-100">
            <iframe
              title="Interactive map of TSL Sustainability office in Teshie-Nungua Estates, Accra, Ghana"
              src={OSM_EMBED_URL}
              width={640}
              height={400}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full border-0"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-600">
            <span>Map data © OpenStreetMap contributors</span>
            <a
              href={externalDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[#0C6460] underline-offset-4 hover:underline"
            >
              Open Full Map
              <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </div>
        </div>
      ) : (
        <div className="bg-[#EFFDFC]/55 p-5">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#0C6460]/20 bg-white text-[#0C6460]">
              <Map className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                Teshie-Nungua Estates, Accra, Ghana
              </p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{address}</p>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-200 bg-white/90 p-3.5 text-xs leading-relaxed text-slate-600">
            <p className="flex items-start gap-2">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>
                To protect your privacy, no third-party map is loaded automatically. Selecting{' '}
                <strong className="font-semibold text-slate-800">Load Interactive Map</strong>{' '}
                connects to OpenStreetMap and may share your IP address with the map provider.
                {externalMediaConsent
                  ? ' External media preferences are currently enabled.'
                  : ''}
              </span>
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2.5">
            <Button
              variant="primary"
              size="md"
              onClick={() => setMapLoaded(true)}
              iconLeft={<Map className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Load Interactive Map
            </Button>
            <a
              href={externalDirectionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition-colors hover:border-[#0C6460] hover:text-[#0C6460]"
            >
              Open Directions
              <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={openCookiePreferences}
              className="inline-flex min-h-11 touch-manipulation items-center px-2.5 text-xs font-semibold text-[#0C6460] underline-offset-4 hover:underline"
            >
              Cookie Settings
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
