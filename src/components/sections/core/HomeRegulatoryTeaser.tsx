import { ArrowRight, CalendarClock, ClipboardCheck } from 'lucide-react';
import { Badge, ButtonLink, Section, SectionHeader } from '../../ui';
import { resolveCmsCta } from '../../../lib/cmsSafety';
import { asRecordArray } from '../../../lib/format';
import type { CmsSectionRow } from '../../../context/CmsContext';

interface RoadmapPhaseItem extends Record<string, unknown> {
  phase?: string;
  status?: string;
  scope?: string;
}

const DEFAULT_ROADMAP_PHASES: RoadmapPhaseItem[] = [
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
  const phases = cmsPhases.length > 0 ? cmsPhases : DEFAULT_ROADMAP_PHASES;
  const headerCta =
    resolveCmsCta(roadmap, 'secondary', null) ?? {
      label: 'Read ESG Hub Guidance',
      url: '/esg#icag-roadmap',
      external: false,
    };

  return (
    <Section tone="plain" padding="md" border="both" container="default" className="bg-white">
      <SectionHeader
        eyebrow={roadmap?.eyebrow || 'Regulatory Compliance Timeline'}
        title={roadmap?.title || 'Ghana ICAG IFRS S1 & S2 Phased Adoption Roadmap'}
        lede={
          roadmap?.body ||
          roadmap?.subtitle ||
          'The Institute of Chartered Accountants, Ghana (ICAG) established a staged implementation schedule aligning corporate reporting entities with ISSB sustainability standards.'
        }
        tone="light"
        action={
          headerCta ? (
            <ButtonLink
              to={headerCta.url}
              external={headerCta.external}
              variant="secondary"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              {headerCta.label}
            </ButtonLink>
          ) : undefined
        }
      />

      {/* Connected Horizontal Milestone Stepper (Desktop Rail + Balanced White Stage Cards) */}
      <div className="relative mt-10">
        {/* Horizontal connecting rail behind stage indicators on desktop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-5 right-[12.5%] left-[12.5%] hidden h-0.5 bg-gradient-to-r from-[#0C6460]/30 via-[#024526]/45 to-[#0C6460]/30 lg:block"
        />

        <ol role="list" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {phases.map((item, idx) => {
            const isPrimaryMandatory = idx === 1;
            const stageNumber = String(idx + 1).padStart(2, '0');

            return (
              <li
                key={`${item.phase}-${idx}`}
                className="relative flex min-w-0 flex-col"
              >
                {/* Numbered Circular Milestone Node */}
                <div className="mb-4 flex items-center gap-3 lg:justify-center">
                  <span
                    className={`relative z-10 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums shadow-2xs ${
                      isPrimaryMandatory
                        ? 'border-2 border-[#B45309] bg-[#024526] text-white ring-4 ring-amber-100'
                        : 'border-2 border-[#0C6460]/35 bg-[#EFFDFC] text-[#024526]'
                    }`}
                  >
                    {stageNumber}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 lg:hidden">
                    <CalendarClock
                      className="h-3.5 w-3.5 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>Stage {stageNumber}</span>
                  </span>
                </div>

                {/* Balanced White Milestone Card */}
                <div
                  className={`relative flex flex-1 flex-col overflow-hidden rounded-2xl border bg-white p-5 ${
                    isPrimaryMandatory
                      ? 'border-[#0C6460]/40 shadow-[var(--shadow-sm)]'
                      : 'border-slate-200 shadow-[var(--shadow-xs)]'
                  }`}
                >
                  {/* Executive Forest / Amber Top Accent Bar on Stage 02 (1 Jan 2027 SPIEs) */}
                  {isPrimaryMandatory ? (
                    <div
                      aria-hidden="true"
                      className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#024526] via-[#0C6460] to-[#B45309]"
                    />
                  ) : null}

                  <div className={`flex flex-wrap items-center justify-between gap-2 ${isPrimaryMandatory ? 'pt-1' : ''}`}>
                    <span className="hidden items-center gap-1.5 text-xs font-semibold text-[#0C6460] tabular-nums lg:inline-flex">
                      <CalendarClock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>Stage {stageNumber}</span>
                    </span>
                    <Badge
                      label={item.status || 'Milestone'}
                      tone={isPrimaryMandatory ? 'amber' : 'teal'}
                    />
                  </div>

                  <h3 className="mt-3.5 font-display text-lg font-bold tracking-tight text-[#024526] tabular-nums">
                    {item.phase}
                  </h3>

                  <p className="mt-2.5 flex-1 text-sm leading-relaxed text-slate-600">
                    {item.scope}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      {/* Cohesive Forest Green Readiness Check CTA Banner (matches CtaBand tone="forest") */}
      <div className="mt-8 flex flex-col justify-between gap-5 rounded-2xl border border-[#024526] bg-[#024526] p-6 text-white shadow-[var(--shadow-sm)] sm:flex-row sm:items-center sm:p-8">
        <div className="min-w-0 max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-amber-200 uppercase">
            <ClipboardCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>Interactive Compliance Self-Assessment</span>
          </p>
          <h3 className="mt-1.5 font-display text-xl font-bold tracking-tight text-white sm:text-2xl">
            Take the 2-Minute IFRS S1/S2 Readiness Check
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-emerald-100/90">
            Identify your statutory Ghana ICAG wave (2027 SPIE vs. 2028 OMA), Year-2 ISSA&nbsp;5000
            limited assurance deadline, and top three priority actions.
          </p>
        </div>

        <div className="shrink-0">
          <ButtonLink
            to="/esg#readiness-checker"
            variant="inverse"
            size="lg"
            data-cta="home_regulatory_readiness_checker"
            iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
          >
            Start 2-Minute Check
          </ButtonLink>
        </div>
      </div>
    </Section>
  );
}
