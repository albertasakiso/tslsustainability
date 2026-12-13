import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Container } from '../../ui';
import { asRecordArray } from '../../../lib/format';
import type { CmsSectionRow } from '../../../context/CmsContext';

interface PartnerGroupItem extends Record<string, unknown> {
  group?: string;
  organizations?: string[];
}

const VERIFIED_INSTITUTIONAL_PARTNERS = [
  'Ministry of Lands and Natural Resources',
  'MESTI',
  'UN Global Compact Network Ghana',
  'Association of Ghana Industries (AGI)',
  'Mövenpick Ambassador Hotel Accra',
  'Perception Management International',
];

const VERIFIED_SUMMIT_SPONSORS = [
  'PwC Ghana',
  'Rango Construction',
  'Inogen Alliance',
  'HPC AG (Germany)',
  'Tahat Global',
  'SLB Consulting',
  'Gibbs West Africa',
];

export function HomeCredibilityBand({
  partnersSection,
}: {
  partnersSection?: CmsSectionRow;
}) {
  const groups = asRecordArray<PartnerGroupItem>(partnersSection?.items);

  const institutionalGroup = groups.find((g) =>
    (g.group ?? '').toLowerCase().includes('institutional')
  );
  const sponsorGroup = groups.find((g) => (g.group ?? '').toLowerCase().includes('sponsor'));

  const partners =
    institutionalGroup?.organizations && institutionalGroup.organizations.length > 0
      ? institutionalGroup.organizations
      : VERIFIED_INSTITUTIONAL_PARTNERS;

  const sponsors =
    sponsorGroup?.organizations && sponsorGroup.organizations.length > 0
      ? sponsorGroup.organizations
      : VERIFIED_SUMMIT_SPONSORS;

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
              {partnersSection?.title || 'Institutional Partners & Summit Sponsors'}
            </h2>
          </div>
          <Link
            to="/about#partners"
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-[#0C6460] underline-offset-4 transition-colors hover:text-[#024526] hover:underline"
          >
            Full Institutional Directory
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 space-y-6">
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

          <div className="border-t border-slate-100 pt-5">
            <p className="text-[11px] font-semibold tracking-[0.12em] text-slate-500 uppercase">
              Summit Sponsors &amp; Technical Contributors
            </p>
            <ul
              role="list"
              className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2.5"
            >
              {sponsors.map((org) => (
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
