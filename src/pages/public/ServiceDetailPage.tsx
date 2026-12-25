import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  GraduationCap,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  Badge,
  ButtonLink,
  Card,
  Container,
  CtaBand,
  EmptyState,
  IconBadge,
  MediaFrame,
  PageHero,
  Prose,
  Section,
  ServiceIcon,
  Skeleton,
  Tag,
} from '../../components/ui';
import { useCms, type AcademyProgramRow, type ServiceRow } from '../../context/CmsContext';
import { asStringArray, formatCurrency, formatDeliveryMode } from '../../lib/format';
import { usePageSeo } from '../../lib/seo';

const ENGAGEMENT_STEPS = [
  {
    step: '01',
    title: 'Scoping and Baseline Review',
    description:
      'We agree engagement objectives with executive sponsors, review existing governance records, and map statutory obligations against the applicable ICAG reporting phase.',
  },
  {
    step: '02',
    title: 'Technical Diagnostic and Data Mapping',
    description:
      'Our advisors examine materiality judgements, operational boundaries, and source data systems across finance, operations, risk, and sustainability functions.',
  },
  {
    step: '03',
    title: 'Drafting and Control Documentation',
    description:
      'Working templates, policy charters, greenhouse gas registers, or draft IFRS S1 and S2 disclosures are prepared with documented calculation assumptions and sign-off controls.',
  },
  {
    step: '04',
    title: 'Handover and Pre-Assurance Orientation',
    description:
      'We walk internal teams and audit committees through the completed evidence pack so management can operate the reporting cycle independently ahead of external review.',
  },
];

function parseFrameworks(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
}

function asPlainSentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

const SERVICE_ACADEMY_KEYWORDS = [
  'ifrs',
  's1',
  's2',
  'issb',
  'gri',
  'tcfd',
  'sasb',
  'taxonomy',
  'ghg',
  'scope',
  'emissions',
  'carbon',
  'climate',
  'assurance',
  'issa',
  '5000',
  'audit',
  'board',
  'governance',
  'strategy',
  'materiality',
  'finance',
  'green',
  'impact',
  'supply',
  'procurement',
  'diligence',
  'stakeholder',
  'social',
  'circular',
  'waste',
  'biodiversity',
  'energy',
  'power',
  'agriculture',
  'mining',
  'banking',
  'policy',
  'regulatory',
  'risk',
  'resilience',
  'esg',
  'reporting',
  'training',
] as const;

function selectRelatedPrograms(
  service: ServiceRow | undefined,
  programs: AcademyProgramRow[]
): AcademyProgramRow[] {
  if (!service || programs.length === 0) return programs.slice(0, 3);
  const haystack = `${service.slug} ${service.title} ${service.category ?? ''} ${service.standard_framework ?? ''} ${service.summary ?? ''}`.toLowerCase();
  const serviceTokens = new Set(
    haystack
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4)
  );

  const scored = programs.map((prog) => {
    const target = `${prog.slug} ${prog.title} ${prog.category ?? ''} ${prog.summary ?? ''} ${prog.overview ?? ''}`.toLowerCase();
    let score = prog.is_featured ? 1 : 0;
    for (const kw of SERVICE_ACADEMY_KEYWORDS) {
      if (haystack.includes(kw) && target.includes(kw)) {
        score += 3;
      }
    }
    for (const token of serviceTokens) {
      if (target.includes(token)) {
        score += 1;
      }
    }
    return { prog, score };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((entry) => entry.prog);
}

export function ServiceDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { services, programs, loading } = useCms();

  const service = services.find((s) => s.slug === slug);

  const relatedServices = useMemo(() => {
    if (!service) return [];
    const others = services.filter((s) => s.slug !== service.slug);
    const sameCategory = others.filter((s) => s.category && s.category === service.category);
    const remaining = others.filter((s) => !sameCategory.includes(s));
    return [...sameCategory, ...remaining].slice(0, 3);
  }, [services, service]);

  const relatedPrograms = useMemo(
    () => selectRelatedPrograms(service, programs),
    [service, programs]
  );

  const deliverables = asStringArray(service?.deliverables);
  const frameworks = parseFrameworks(service?.standard_framework);
  const overviewParagraphs = (service?.description || service?.summary || '')
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean);

  usePageSeo({
    title: service ? service.title : 'Advisory Service',
    description:
      service?.summary ||
      'Detailed ESG advisory scope, reference frameworks, and client deliverables from TSL Sustainability.',
    path: `/services/${slug ?? ''}`,
    image: service?.cover_image_url || undefined,
    noIndex: !loading && !service,
    jsonLd: service
      ? [
          {
            '@context': 'https://schema.org',
            '@type': 'Service',
            name: service.title,
            description: service.summary || service.description,
            url: `https://tslsustainability.com/services/${service.slug}`,
            provider: {
              '@type': 'Organization',
              name: 'TSL Sustainability Ltd',
              url: 'https://tslsustainability.com',
            },
            areaServed: ['Ghana', 'West Africa', 'Africa'],
            serviceType: service.category || 'ESG Advisory',
          },
          {
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Home',
                item: 'https://tslsustainability.com/',
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Services',
                item: 'https://tslsustainability.com/services',
              },
              {
                '@type': 'ListItem',
                position: 3,
                name: service.title,
                item: `https://tslsustainability.com/services/${service.slug}`,
              },
            ],
          },
        ]
      : undefined,
  });

  if (!loading && !service) {
    return (
      <>
        <PageHero
          eyebrow="Advisory Practices"
          title="Advisory Service Not Found"
          lede="The requested practice page could not be located in our published directory."
          breadcrumbs={[
            { label: 'Home', to: '/' },
            { label: 'Services', to: '/services' },
            { label: 'Not Found' },
          ]}
          compact
        />
        <Section tone="plain" padding="md" container="narrow">
          <h2 className="visually-hidden">Browse Available Practices</h2>
          <EmptyState
            title="Explore Published Advisory Services"
            description="Browse all TSL Sustainability ESG advisory practices, IFRS S1 and S2 reporting mandates, and assurance readiness scopes."
            actionLabel="Browse All Services"
            actionTo="/services"
          />
        </Section>
      </>
    );
  }

  if (!service) {
    return (
      <>
        <div className="bg-[#024526] py-16">
          <Container>
            <h1 id="main-content" tabIndex={-1} className="visually-hidden">
              Loading Advisory Practice…
            </h1>
            <Skeleton variant="line" count={3} className="max-w-xl opacity-30" />
          </Container>
        </div>
        <Section tone="plain" padding="md" container="default">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="space-y-6 lg:col-span-8">
              <Skeleton variant="media" />
              <Skeleton variant="line" count={5} />
            </div>
            <div className="lg:col-span-4">
              <Skeleton variant="list" count={3} />
            </div>
          </div>
        </Section>
      </>
    );
  }

  const rfpUrl = `/contact?tab=rfp&service=${encodeURIComponent(service.title)}`;

  return (
    <>
      <PageHero
        eyebrow={service.category || 'ESG Advisory Practice'}
        title={service.title}
        lede={service.summary}
        mediaUrl={service.cover_image_url}
        mediaAlt={service.title}
        breadcrumbs={[
          { label: 'Home', to: '/' },
          { label: 'Services', to: '/services' },
          { label: service.title },
        ]}
        actions={
          <>
            <ButtonLink
              to={rfpUrl}
              variant="inverse"
              size="lg"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Request Technical Proposal
            </ButtonLink>
            <ButtonLink
              to="/services"
              variant="ghost"
              size="lg"
              iconLeft={<ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              All Services
            </ButtonLink>
          </>
        }
      />

      <Section tone="plain" padding="md" container="default">
        <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Primary Column */}
          <div className="min-w-0 space-y-10 lg:col-span-8">
            {service.cover_image_url ? (
              <MediaFrame
                src={service.cover_image_url}
                alt={service.title}
                ratio="16/9"
                priority
                width={960}
                height={540}
              />
            ) : null}

            {/* Overview */}
            <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-8">
              <div className="flex flex-wrap items-center gap-3">
                <IconBadge
                  icon={<ServiceIcon name={service.icon_name || service.title} className="h-5 w-5" />}
                  tone="teal"
                  size="md"
                />
                {service.category ? <Badge label={service.category} tone="slate" /> : null}
              </div>

              <h2 className="mt-5 text-2xl font-bold tracking-tight text-slate-900">
                Practice Overview
              </h2>

              <Prose className="mt-4">
                {overviewParagraphs.map((paragraph, idx) => (
                  <p key={idx}>{paragraph}</p>
                ))}
              </Prose>
            </article>

            {/* Deliverables: Clean Numbered Two-Column List in Plain Sentences */}
            {deliverables.length > 0 ? (
              <section
                aria-labelledby="deliverables-heading"
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-8"
              >
                <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Client Outputs
                </p>
                <h2
                  id="deliverables-heading"
                  className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900"
                >
                  Engagement Deliverables
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Typical outputs delivered under this advisory practice, calibrated to your
                  entity’s regulatory scope and governance structure.
                </p>

                <ol role="list" className="mt-6 grid gap-4 sm:grid-cols-2">
                  {deliverables.map((item, idx) => (
                    <li
                      key={`${item}-${idx}`}
                      className="flex min-w-0 items-start gap-3.5 rounded-xl border border-slate-200/80 bg-[var(--surface-page)] p-4"
                    >
                      <span className="mt-0.5 font-mono text-xs font-bold text-[#0C6460] tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <p className="min-w-0 text-sm leading-relaxed text-slate-800">
                        {asPlainSentence(item)}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {/* Engagement Process Steps */}
            <section
              aria-labelledby="process-heading"
              className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-8"
            >
              <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                How We Work
              </p>
              <h2
                id="process-heading"
                className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900"
              >
                Engagement Process
              </h2>

              <ol role="list" className="mt-6 divide-y divide-slate-200">
                {ENGAGEMENT_STEPS.map((phase) => (
                  <li
                    key={phase.step}
                    className="grid gap-2 py-5 first:pt-0 last:pb-0 sm:grid-cols-12 sm:gap-4"
                  >
                    <div className="sm:col-span-4">
                      <span className="font-mono text-xs font-bold text-[#0C6460] tabular-nums">
                        Stage {phase.step}
                      </span>
                      <h3 className="mt-1 text-base font-bold text-slate-900">{phase.title}</h3>
                    </div>
                    <p className="text-sm leading-relaxed text-slate-600 sm:col-span-8">
                      {phase.description}
                    </p>
                  </li>
                ))}
              </ol>
            </section>
          </div>

          {/* Sticky Reference Sidebar */}
          <aside className="print-keep min-w-0 space-y-6 lg:sticky lg:top-24 lg:col-span-4">
            <Card tone="tint" padding="md" as="div">
              <h2 className="text-base font-bold text-[#024526]">
                Frameworks &amp; Audience
              </h2>

              <dl className="mt-4 space-y-5 text-sm">
                {frameworks.length > 0 ? (
                  <div>
                    <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      <span>Relevant Frameworks</span>
                    </dt>
                    <dd className="mt-2.5">
                      <ul role="list" className="flex flex-wrap gap-1.5">
                        {frameworks.map((fw) => (
                          <li key={fw}>
                            <Tag label={fw} tone="emerald" />
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                ) : null}

                {service.target_audience ? (
                  <div className="border-t border-[#0C6460]/15 pt-4">
                    <dt className="flex items-center gap-1.5 text-xs font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                      <Users className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      <span>Primary Client Roles</span>
                    </dt>
                    <dd className="mt-1.5 text-sm leading-relaxed text-slate-700">
                      {service.target_audience}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div className="mt-6 space-y-2.5 border-t border-[#0C6460]/15 pt-5">
                <ButtonLink
                  to={rfpUrl}
                  variant="primary"
                  size="md"
                  className="w-full justify-center"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Request Proposal (RFP)
                </ButtonLink>
                <ButtonLink
                  to="/esg"
                  variant="secondary"
                  size="md"
                  className="w-full justify-center"
                >
                  View Ghana ICAG Roadmap
                </ButtonLink>
              </div>
            </Card>

            {/* Related Academy Programmes */}
            {relatedPrograms.length > 0 ? (
              <Card tone="plain" padding="md" as="div">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-xs font-bold tracking-[0.12em] text-[#024526] uppercase">
                    <GraduationCap className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                    <span>Related Academy Programmes</span>
                  </h2>
                  <Link
                    to="/academy"
                    className="inline-flex min-h-11 shrink-0 items-center px-2 text-xs font-semibold text-[#0C6460] underline-offset-4 hover:underline"
                  >
                    All programmes
                  </Link>
                </div>

                <ul role="list" className="mt-4 divide-y divide-slate-100">
                  {relatedPrograms.map((prog) => (
                    <li key={prog.id} className="py-3.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/academy/${prog.slug}`}
                        className="block text-sm font-semibold text-slate-900 transition-colors hover:text-[#0C6460]"
                      >
                        {prog.title}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span>{formatDeliveryMode(prog.delivery_mode)}</span>
                        <span className="font-semibold text-[#024526] tabular-nums">
                          {formatCurrency(prog.standard_fee, prog.currency)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}

            {/* Related Services */}
            {relatedServices.length > 0 ? (
              <Card tone="plain" padding="md" as="div">
                <h2 className="text-xs font-bold tracking-[0.12em] text-slate-500 uppercase">
                  Related Advisory Practices
                </h2>
                <ul role="list" className="mt-4 divide-y divide-slate-100">
                  {relatedServices.map((rel) => (
                    <li key={rel.id} className="py-3.5 first:pt-0 last:pb-0">
                      <Link
                        to={`/services/${rel.slug}`}
                        className="group block text-sm font-semibold text-slate-900 transition-colors hover:text-[#0C6460]"
                      >
                        {rel.title}
                        {rel.standard_framework ? (
                          <span className="mt-0.5 block text-xs font-normal text-slate-500">
                            {rel.standard_framework}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </aside>
        </div>

        {/* Bottom RFP CTA Band */}
        <div className="mt-14">
          <CtaBand
            eyebrow="Request for Proposal"
            title={`Discuss ${service.title} With Our Practice`}
            lede="Submit an advisory enquiry to outline your reporting calendar, entity classification, and required deliverables."
            tone="forest"
            primaryAction={
              <ButtonLink
                to={rfpUrl}
                variant="inverse"
                size="lg"
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Submit Proposal Request
              </ButtonLink>
            }
            secondaryAction={
              <ButtonLink
                to="/academy"
                variant="ghost"
                size="lg"
                className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                Browse Related Training
              </ButtonLink>
            }
          />
        </div>
      </Section>
    </>
  );
}
