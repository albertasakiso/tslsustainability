import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  Building2,
  GraduationCap,
  Monitor,
  Users,
} from 'lucide-react';
import { Badge, ButtonLink, IconBadge, Section, Skeleton } from '../../ui';
import { resolveCmsCta } from '../../../lib/cmsSafety';
import {
  asRecordArray,
  formatCurrency,
  formatDeliveryMode,
  formatNumber,
} from '../../../lib/format';
import type { AcademyProgramRow, CmsSectionRow } from '../../../context/CmsContext';

const VERIFIED_DELIVERY_MODES = [
  {
    title: 'In-Person (Accra)',
    detail: 'Facilitated executive rooms and tabletop drafting clinics in Accra.',
    icon: Building2,
  },
  {
    title: 'Virtual Live',
    detail: 'Interactive instructor-led online classrooms across Ghana and Africa.',
    icon: Monitor,
  },
  {
    title: 'Hybrid Cohorts',
    detail: 'Combined in-room and remote corporate sessions for multi-branch teams.',
    icon: Users,
  },
];

const VERIFIED_FORMATS = [
  {
    title: 'Training Programmes',
    description:
      'Structured multi-day executive curricula tailored to finance, risk, and sustainability teams.',
  },
  {
    title: 'Hands-On Workshops',
    description:
      'Template-driven clinics where teams draft IFRS S1 and S2 disclosures and GHG inventories.',
  },
  {
    title: 'Expert Seminars',
    description: 'Focused technical briefings for boards, audit committees, and senior leadership.',
  },
  {
    title: 'Online Webinars',
    description:
      'Live virtual updates on ISSB interpretations, ICAG milestones, and assurance standards.',
  },
  {
    title: 'Technical Memos',
    description:
      'Practical guidance notes examining disclosure mechanics for Ghanaian corporate preparers.',
  },
  {
    title: 'Research Findings',
    description:
      'Applied studies investigating sustainability reporting and corporate resilience in developing economies.',
  },
];

export function HomeAcademySection({
  academySection,
  programs,
  loading,
}: {
  academySection?: CmsSectionRow;
  programs: AcademyProgramRow[];
  loading: boolean;
}) {
  const cmsFormats = asRecordArray<{ title?: string; description?: string }>(academySection?.items);
  const formats = cmsFormats.length > 0 ? cmsFormats : VERIFIED_FORMATS;
  const featuredPrograms = programs.slice(0, 3);
  const primaryCta = resolveCmsCta(academySection, 'primary', {
    label: 'Explore TSL Academy',
    url: '/academy',
  });
  const secondaryCta = resolveCmsCta(academySection, 'secondary', {
    label: 'Verify Certificate',
    url: '/verify',
  });

  return (
    <Section tone="plain" padding="md" border="both" container="default" className="bg-white">
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="min-w-0 lg:col-span-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge label="ISSB Training Partner" tone="teal" size="md" />
            <Badge label="Verifiable Credentials" tone="emerald" size="md" />
          </div>

          <p className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
            <GraduationCap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>{academySection?.eyebrow || 'TSL Academy'}</span>
          </p>

          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-3xl">
            {academySection?.title ||
              'TSL Academy: Executive Capacity Building for Preparers, Boards & Auditors'}
          </h2>

          <p className="mt-4 text-sm leading-relaxed text-slate-700 break-words [overflow-wrap:anywhere] sm:text-base">
            {academySection?.body ||
              'TSL Academy equips CFOs, finance controllers, ESG managers, internal auditors, risk officers, and company secretaries with practical reporting mechanics, disclosure drafting clinics, technical memos, and verifiable credentials.'}
          </p>

          {/* Delivery Modes */}
          <div className="mt-7 space-y-3 border-t border-slate-200 pt-6">
            <p className="text-xs font-semibold tracking-[0.12em] text-slate-500 uppercase">
              Programme Delivery Modes
            </p>
            <ul role="list" className="space-y-3">
              {VERIFIED_DELIVERY_MODES.map((mode) => {
                const Icon = mode.icon;
                return (
                  <li key={mode.title} className="flex items-start gap-3">
                    <IconBadge
                      icon={<Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                      tone="teal"
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{mode.title}</p>
                      <p className="text-xs leading-relaxed text-slate-600">{mode.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {primaryCta || secondaryCta ? (
            <div className="mt-8 flex flex-wrap gap-3">
              {primaryCta ? (
                <ButtonLink
                  to={primaryCta.url}
                  external={primaryCta.external}
                  variant="primary"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {primaryCta.label}
                </ButtonLink>
              ) : null}
              {secondaryCta ? (
                <ButtonLink
                  to={secondaryCta.url}
                  external={secondaryCta.external}
                  variant="secondary"
                  iconLeft={<Award className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {secondaryCta.label}
                </ButtonLink>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="min-w-0 lg:col-span-7">
          <div className="grid gap-4 sm:grid-cols-2">
            {formats.map((fmt, idx) => (
              <article
                key={`${fmt.title}-${idx}`}
                className="rounded-2xl border border-slate-200 bg-[var(--surface-page)] p-5"
              >
                <div className="flex items-center gap-2.5">
                  <BookOpen
                    className="h-4 w-4 shrink-0 text-[#0C6460]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h3 className="text-sm font-bold text-slate-900">{fmt.title}</h3>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">{fmt.description}</p>
              </article>
            ))}
          </div>

          <div className="mt-6 rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC]/70 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold tracking-[0.12em] text-[#024526] uppercase">
                Published Executive Curricula
              </h3>
              <Link
                to="/academy"
                className="inline-flex min-h-11 items-center gap-1 px-1 text-xs font-semibold text-[#0C6460] underline-offset-4 hover:underline"
              >
                All {formatNumber(programs.length || 9)} Programmes
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </div>

            {loading && featuredPrograms.length === 0 ? (
              <Skeleton variant="list" count={3} className="mt-4" />
            ) : featuredPrograms.length > 0 ? (
              <ul role="list" className="mt-4 divide-y divide-[#0C6460]/15">
                {featuredPrograms.map((prog) => (
                  <li
                    key={prog.id}
                    className="flex flex-col justify-between gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        {prog.code ? (
                          <span className="font-mono text-[11px] font-semibold text-[#0C6460]">
                            {prog.code}
                          </span>
                        ) : null}
                        <Link
                          to={`/academy/${prog.slug}`}
                          className="truncate text-sm font-semibold text-slate-900 transition-colors hover:text-[#0C6460]"
                        >
                          {prog.title}
                        </Link>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600">
                        {formatDeliveryMode(prog.delivery_mode)}
                        {prog.duration_label ? ` · ${prog.duration_label}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 font-display text-sm font-bold text-[#024526] tabular-nums">
                      {formatCurrency(prog.standard_fee, prog.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-xs text-slate-600">
                Programme outlines and cohort dates are available in the{' '}
                <Link to="/academy" className="font-semibold text-[#0C6460] underline">
                  TSL Academy catalogue
                </Link>
                .
              </p>
            )}
          </div>
        </div>
      </div>
    </Section>
  );
}
