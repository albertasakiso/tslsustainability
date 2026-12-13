import { ArrowRight, CalendarClock } from 'lucide-react';
import { Badge, ButtonLink, Section, SectionHeader } from '../../ui';
import { resolveCmsCta } from '../../../lib/cmsSafety';
import { asRecordArray } from '../../../lib/format';
import type { CmsSectionRow } from '../../../context/CmsContext';

interface RoadmapPhaseItem extends Record<string, unknown> {
  phase?: string;
  status?: string;
  scope?: string;
}

const VERIFIED_ROADMAP_PHASES: RoadmapPhaseItem[] = [
  {
    phase: '2024 – 2026',
    status: 'Voluntary Early Adoption',
    scope:
      'Reporting entities establish board governance, materiality procedures, Scope 1 and Scope 2 emissions baselines, and pilot IFRS S1 and S2 disclosures.',
  },
  {
    phase: '1 January 2027',
    status: 'Mandatory: SPIEs',
    scope:
      'Listed issuers, regulated financial institutions, insurers, and Significant Public Interest Entities begin mandatory annual IFRS S1 and S2 reporting.',
  },
  {
    phase: '1 January 2028',
    status: 'Mandatory: OMAs',
    scope:
      'Mandatory IFRS S1 and S2 reporting extends to Other Mandatory Adopters designated under Institute of Chartered Accountants, Ghana guidelines.',
  },
  {
    phase: 'Year 2 Onward',
    status: 'Limited Assurance (ISSA 5000)',
    scope:
      'Independent external limited assurance over sustainability disclosures becomes mandatory from the second year of required adoption.',
  },
];

export function HomeRegulatoryTeaser({ roadmap }: { roadmap?: CmsSectionRow }) {
  const cmsPhases = asRecordArray<RoadmapPhaseItem>(roadmap?.items);
  const phases = cmsPhases.length > 0 ? cmsPhases : VERIFIED_ROADMAP_PHASES;
  const headerCta =
    resolveCmsCta(roadmap, 'secondary', null) ?? {
      label: 'Read ESG Hub Guidance',
      url: '/esg#icag-roadmap',
      external: false,
    };

  return (
    <Section tone="ink" padding="md" container="default">
      <SectionHeader
        eyebrow={roadmap?.eyebrow || 'Regulatory Compliance Timeline'}
        title={roadmap?.title || 'Ghana ICAG IFRS S1 & S2 Phased Adoption Roadmap'}
        lede={
          roadmap?.body ||
          roadmap?.subtitle ||
          'The Institute of Chartered Accountants, Ghana (ICAG) established a staged implementation schedule aligning corporate reporting entities with ISSB sustainability standards.'
        }
        tone="dark"
        action={
          headerCta ? (
            <ButtonLink
              to={headerCta.url}
              external={headerCta.external}
              variant="inverse"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              {headerCta.label}
            </ButtonLink>
          ) : undefined
        }
      />

      <ol
        role="list"
        className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
      >
        {phases.map((item, idx) => (
          <li
            key={`${item.phase}-${idx}`}
            className="flex min-w-0 flex-col rounded-2xl border border-white/15 bg-white/[0.04] p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-200 tabular-nums">
                <CalendarClock className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>Stage {String(idx + 1).padStart(2, '0')}</span>
              </span>
              <Badge
                label={item.status || 'Milestone'}
                tone={idx === 1 ? 'amber' : 'inverse'}
              />
            </div>

            <h3 className="mt-4 font-display text-lg font-bold tracking-tight text-white tabular-nums">
              {item.phase}
            </h3>

            <p className="mt-2.5 flex-1 text-sm leading-relaxed text-emerald-100/85">
              {item.scope}
            </p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
