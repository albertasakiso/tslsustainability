import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Container } from '../../ui';
import { asRecordArray } from '../../../lib/format';
import { useCms, type CmsSectionRow } from '../../../context/CmsContext';

interface PartnerGroupItem extends Record<string, unknown> {
  group?: string;
  organizations?: string[];
}

const VERIFIED_INSTITUTIONAL_PARTNERS = [
  'Ministry of Lands and Natural Resources',
  'Ministry of Environment, Science & Technology (MEST)',
  'UN Global Compact Network Ghana',
  'Association of Ghana Industries (AGI)',
  'Mövenpick Ambassador Hotel Accra',
  'Perception Management International',
];

const VERIFIED_MEDIA_PARTNERS = [
  'Daily Graphic',
  'GBC News',
  'Metro TV',
  'Citi FM',
  'GhanaWeb',
  'Joy News',
];

function sanitizeOrganizationName(name: string): string {
  return name
    .replace(/Ministry of Environment,\s*Science,\s*Technology and Innovation\s*\(MESTI\)/gi, 'Ministry of Environment, Science & Technology (MEST)')
    .replace(/\bMESTI\b/g, 'MEST');
}

export function HomeCredibilityBand({
  partnersSection,
}: {
  partnersSection?: CmsSectionRow;
}) {
  const { partnersSponsors } = useCms();
  const hasLiveDirectory = partnersSponsors.some((p) => p.is_published !== false);

  const groups = asRecordArray<PartnerGroupItem>(partnersSection?.items);

  const institutionalGroup = groups.find((g) =>
    (g.group ?? '').toLowerCase().includes('institutional')
  );
  const mediaGroup = groups.find((g) => (g.group ?? '').toLowerCase().includes('media'));

  const partners = (
    institutionalGroup?.organizations && institutionalGroup.organizations.length > 0
      ? institutionalGroup.organizations
      : VERIFIED_INSTITUTIONAL_PARTNERS
  ).map(sanitizeOrganizationName);

  const mediaPartners = (
    mediaGroup?.organizations && mediaGroup.organizations.length > 0
      ? mediaGroup.organizations
      : VERIFIED_MEDIA_PARTNERS
  ).map(sanitizeOrganizationName);

  return (
    <section
      aria-labelledby="credibility-band-heading"
      className="border-b border-slate-200 bg-white py-10 sm:py-12"
    >
      <Container>
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200/80 pb-5 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase break-words [overflow-wrap:anywhere]">
              {partnersSection?.eyebrow || '2025 Africa Global ESG Summit · Accra'}
            </p>
            <h2
              id="credibility-band-heading"
              className="mt-1 text-base font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-lg"
            >
              {hasLiveDirectory
                ? 'Summit Broadcast & National Media Coverage'
                : partnersSection?.title || 'Institutional Partners & Media Coverage'}
            </h2>
          </div>
          <Link
            to="/about#live-partners"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-[#0C6460] underline-offset-4 transition-colors hover:text-[#024526] hover:underline"
          >
            Full Partners, Clients &amp; Sponsors Directory
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 space-y-6">
          {!hasLiveDirectory ? (
            <div>
              <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">
                Institutional &amp; Convening Partners
              </p>
              <ul
                role="list"
                className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2.5"
              >
                {partners.map((org) => (
                  <li
                    key={org}
                    className="font-display text-sm font-semibold tracking-tight text-slate-800"
                  >
                    {org}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className={!hasLiveDirectory ? 'border-t border-slate-100 pt-5' : ''}>
            <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">
              2025 Africa Global ESG Summit · Verified Media Coverage Partners
            </p>
            <ul
              role="list"
              className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2.5"
            >
              {mediaPartners.map((org) => (
                <li
                  key={org}
                  className="font-display text-sm font-semibold tracking-tight text-slate-700"
                >
                  {org}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Container>
    </section>
  );
}
