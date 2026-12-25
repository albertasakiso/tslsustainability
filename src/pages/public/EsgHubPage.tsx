import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  GraduationCap,
  Leaf,
  Scale,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { IfrsReadinessChecker } from '../../components/sections/esg/IfrsReadinessChecker';

const AdCampaignEngine = lazy(() =>
  import('../../components/ads/AdCampaignEngine').then((m) => ({
    default: m.AdCampaignEngine,
  }))
);
import {
  Accordion,
  Badge,
  ButtonLink,
  Card,
  CtaBand,
  IconBadge,
  MediaFrame,
  PageHero,
  Prose,
  Section,
  ServiceIcon,
  Skeleton,
  type AccordionItem,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { resolveCmsCta } from '../../lib/cmsSafety';
import { asRecordArray, formatCurrency, formatDeliveryMode } from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

const TOC_ITEMS = [
  { id: 'three-pillars', label: 'Three ESG Pillars' },
  { id: 'icag-roadmap', label: 'Ghana ICAG Roadmap' },
  { id: 'readiness-checker', label: 'IFRS S1/S2 Readiness Check' },
  { id: 'ghg-and-assurance', label: 'Scope 1 & 2 and ISSA 5000' },
  { id: 'glossary', label: 'Standards Glossary' },
  { id: 'programmes-and-advisory', label: 'Programmes & Advisory' },
];

const FALLBACK_PILLARS = [
  {
    pillar: 'Environmental (E)',
    summary:
      'Climate-related physical and transition risks, Scope 1 and Scope 2 greenhouse gas emissions inventories, energy efficiency, water stewardship, waste and circular economy management, and land or biodiversity impacts.',
  },
  {
    pillar: 'Social (S)',
    summary:
      'Workforce occupational health and safety, labour standards, diversity and inclusion, local community engagement, human rights across supply chains, and customer product safety.',
  },
  {
    pillar: 'Governance (G)',
    summary:
      'Board oversight of sustainability risks and opportunities, audit committee assurance readiness, executive remuneration alignment, ethics and anti-corruption controls, data privacy, and transparent reporting governance.',
  },
];

const FALLBACK_ROADMAP = [
  {
    phase: '2024 – 2026',
    status: 'Voluntary Early Adoption',
    scope:
      'Preparers build governance structures, materiality frameworks, Scope 1 and Scope 2 GHG data pipelines, and dry-run IFRS S1 and S2 disclosures.',
  },
  {
    phase: '1 January 2027',
    status: 'Mandatory for Significant Public Interest Entities (SPIEs)',
    scope:
      'Listed companies, regulated financial institutions, insurers, and significant public interest entities begin mandatory annual reporting under IFRS S1 and IFRS S2, including Scope 1 and 2 GHG emissions.',
  },
  {
    phase: '1 January 2028',
    status: 'Mandatory for Other Mandatory Adopters (OMAs)',
    scope:
      'Expanded mandatory compliance across other designated public interest and large regulated entities under Institute of Chartered Accountants, Ghana guidelines.',
  },
  {
    phase: 'Year 2 of Mandatory Adoption Onward',
    status: 'Mandatory Limited Assurance (ISSA 5000)',
    scope:
      'Independent external limited assurance over sustainability disclosures becomes mandatory, requiring documented internal controls, calculation methodologies, and verifiable audit trails.',
  },
];

const FALLBACK_GHG_STEPS = [
  {
    step: '01. Organizational Boundary',
    detail:
      'Establish operational or financial control consolidation boundaries matching the entity’s financial statements.',
  },
  {
    step: '02. Activity Data Collection',
    detail:
      'Capture verifiable fuel invoices, generator logs, fleet consumption, and utility electricity bills across all facilities.',
  },
  {
    step: '03. Emission Factor Governance',
    detail:
      'Apply documented, auditable GHG Protocol and grid emission factors with version control and review sign-off.',
  },
  {
    step: '04. Pre-Assurance Evidence Pack',
    detail:
      'Compile methodology narratives, reconciliation workpapers, and management assertions aligned with ISSA 5000 limited assurance expectations.',
  },
];

const GLOSSARY_ENTRIES: { id: string; term: string; category: string; definition: string }[] = [
  {
    id: 'ifrs-s1',
    term: 'IFRS S1 — General Requirements for Disclosure of Sustainability-related Financial Information',
    category: 'ISSB Standard',
    definition:
      'Sets out the core requirement for an entity to disclose material information about sustainability-related risks and opportunities that could reasonably be expected to affect cash flows, access to finance, or cost of capital over the short, medium, or long term. Disclosures are structured around four pillars: Governance, Strategy, Risk Management, and Metrics and Targets.',
  },
  {
    id: 'ifrs-s2',
    term: 'IFRS S2 — Climate-related Disclosures',
    category: 'ISSB Standard',
    definition:
      'Specifies climate-related disclosure requirements building on IFRS S1, covering physical and transition climate risks, scenario analysis, climate resilience, and absolute gross Scope 1, Scope 2, and applicable Scope 3 greenhouse gas emissions measured in accordance with the GHG Protocol Corporate Standard.',
  },
  {
    id: 'issb',
    term: 'ISSB — International Sustainability Standards Board',
    category: 'Standard Setter',
    definition:
      'The independent standard-setting board established by the IFRS Foundation to establish a global baseline of investor-focused sustainability disclosure standards. TSL Academy is an accredited ISSB Training Partner.',
  },
  {
    id: 'icag',
    term: 'ICAG — Institute of Chartered Accountants, Ghana',
    category: 'Ghana Regulator',
    definition:
      'Ghana’s statutory accountancy regulator responsible for setting accounting and sustainability reporting standards in Ghana, including the phased adoption roadmap for IFRS S1, IFRS S2, and subsequent limited assurance.',
  },
  {
    id: 'spie',
    term: 'SPIEs — Significant Public Interest Entities',
    category: 'Ghana 2027 Cohort',
    definition:
      'Entities designated under ICAG’s adoption schedule—such as listed issuers, regulated banks, insurance companies, and major public interest institutions—required to begin mandatory annual reporting under IFRS S1 and IFRS S2 from 1 January 2027.',
  },
  {
    id: 'oma',
    term: 'OMAs — Other Mandatory Adopters',
    category: 'Ghana 2028 Cohort',
    definition:
      'Large regulated and public interest entities included in the second mandatory wave of Ghana’s ICAG roadmap, commencing required IFRS S1 and IFRS S2 reporting from 1 January 2028.',
  },
  {
    id: 'scope-1-2',
    term: 'Scope 1 & Scope 2 Greenhouse Gas Emissions',
    category: 'GHG Protocol',
    definition:
      'Scope 1 covers direct greenhouse gas emissions from sources owned or controlled by the reporting entity, such as standby diesel generators, company vehicle fleets, and industrial combustion. Scope 2 covers indirect emissions arising from purchased electricity, steam, heating, or cooling supplied to the entity’s facilities.',
  },
  {
    id: 'issa-5000',
    term: 'ISSA 5000 — International Standard on Sustainability Assurance',
    category: 'Assurance Standard',
    definition:
      'The global standard issued by the IAASB governing independent limited and reasonable assurance engagements over sustainability information. Under Ghana’s phased roadmap, external limited assurance becomes mandatory from the second year of required IFRS S1 and S2 reporting.',
  },
  {
    id: 'materiality',
    term: 'Financial Materiality & Double Materiality',
    category: 'Reporting Principle',
    definition:
      'Under IFRS S1, information is material if omitting, misstating, or obscuring it could reasonably influence decisions made by primary users of general purpose financial reports. Double materiality extends this assessment to include significant outward impacts of an entity’s operations on the environment and society, as applied alongside GRI reporting.',
  },
  {
    id: 'eu-taxonomy',
    term: 'EU Taxonomy — European Union Classification System for Sustainable Economic Activities',
    category: 'Global Framework',
    definition:
      'A science-based classification framework defining criteria for environmentally sustainable economic activities across climate change mitigation, climate adaptation, circular economy, water stewardship, pollution prevention, and biodiversity. African exporters, multinational subsidiaries, and green-finance issuers align with EU Taxonomy criteria to access European capital markets and sustainable supply chains.',
  },
  {
    id: 'gri-standards',
    term: 'GRI Standards — Global Reporting Initiative Sustainability Reporting Standards',
    category: 'Impact Reporting',
    definition:
      'The world’s most widely used modular framework for impact-focused sustainability reporting, covering universal, sector-specific (including Oil & Gas, Coal, Mining, and Agriculture), and topic-specific standards. GRI complements investor-focused IFRS S1 and S2 disclosures by documenting an organization’s outward environmental, social, and economic impacts for broader stakeholders.',
  },
  {
    id: 'tcfd-sasb',
    term: 'TCFD & SASB — Task Force on Climate-related Financial Disclosures & Sustainability Accounting Standards Board',
    category: 'Global Frameworks',
    definition:
      'Foundational market disclosure frameworks now consolidated into the ISSB’s IFRS S1 and IFRS S2 standards. TCFD established the four-pillar Governance, Strategy, Risk Management, and Metrics & Targets architecture, while SASB provides 77 industry-specific disclosure topics and accounting metrics that entities must consider when identifying material sustainability risks under IFRS S1.',
  },
  {
    id: 'un-sdgs',
    term: 'UN SDGs — United Nations Sustainable Development Goals',
    category: 'Global Agenda',
    definition:
      'The 17 interconnected global goals adopted under the 2030 Agenda for Sustainable Development—including SDG 7 (Affordable and Clean Energy), SDG 8 (Decent Work and Economic Growth), SDG 12 (Responsible Consumption and Production), and SDG 13 (Climate Action). Organizations map corporate ESG strategies and climate financing initiatives to measurable SDG outcomes to demonstrate alignment with national and global development priorities.',
  },
];

export function EsgHubPage() {
  const { getSection, isSectionVisible, programs, services, events, loading } = useCms();
  const [activeSectionId, setActiveSectionId] = useState<string>(TOC_ITEMS[0].id);

  // Dynamically resolve the next open upcoming workshop (date-aware; replaces stale hardcoded slugs)
  const nextUpcomingWorkshop = useMemo(() => {
    const now = Date.now();
    const openUpcoming = events
      .filter((ev) => {
        const openStatus = ev.status === 'registration_open' || ev.status === 'published';
        const endTs = Date.parse(ev.end_date || ev.start_date);
        const notEnded = Number.isFinite(endTs) ? endTs >= now : true;
        return openStatus && notEnded;
      })
      .sort((a, b) => Date.parse(a.start_date) - Date.parse(b.start_date));

    return (
      openUpcoming.find((ev) =>
        `${ev.title} ${ev.slug}`.toLowerCase().includes('ifrs')
      ) ?? openUpcoming[0] ?? null
    );
  }, [events]);

  const upcomingWorkshopUrl = nextUpcomingWorkshop
    ? `/events/${nextUpcomingWorkshop.slug}`
    : '/events';
  const upcomingWorkshopLabel = nextUpcomingWorkshop
    ? 'Upcoming Preparers Workshop'
    : 'Browse Upcoming Workshops';

  const heroSection = getSection('esg', 'hero');
  const overview = getSection('esg', 'overview');
  const roadmap = getSection('esg', 'ghana_ifrs_roadmap');
  const assurance = getSection('esg', 'assurance_and_ghg');
  const ctaSection = getSection('esg', 'cta');

  const heroSource = heroSection ?? overview;
  const heroPrimaryCta = resolveCmsCta(heroSource, 'primary', {
    label: 'Take IFRS S1/S2 Readiness Check',
    url: '#readiness-checker',
  });
  const heroSecondaryCta = resolveCmsCta(heroSource, 'secondary', {
    label: 'Join an Academy Workshop',
    url: '/academy',
  });
  const rawRoadmapCta = resolveCmsCta(roadmap, 'primary', {
    label: upcomingWorkshopLabel,
    url: upcomingWorkshopUrl,
  });
  const roadmapCta =
    rawRoadmapCta && rawRoadmapCta.url.includes('dec-2026')
      ? { ...rawRoadmapCta, url: upcomingWorkshopUrl, label: upcomingWorkshopLabel }
      : rawRoadmapCta;
  const assuranceCta = resolveCmsCta(assurance, 'primary', {
    label: 'Scope 1 & 2 Advisory Practice',
    url: '/services/scope-1-2-ghg-accounting-transparency',
  });
  const ctaPrimary = resolveCmsCta(ctaSection, 'primary', {
    label: 'Request Advisory Proposal',
    url: '/contact?tab=rfp',
  });
  const rawCtaSecondary = resolveCmsCta(ctaSection, 'secondary', {
    label: upcomingWorkshopLabel,
    url: upcomingWorkshopUrl,
  });
  const ctaSecondary =
    rawCtaSecondary && rawCtaSecondary.url.includes('dec-2026')
      ? { ...rawCtaSecondary, url: upcomingWorkshopUrl, label: upcomingWorkshopLabel }
      : rawCtaSecondary;
  const showCtaSection = isSectionVisible('esg', 'cta');

  const cmsPillars = asRecordArray<{ pillar?: string; summary?: string }>(overview?.items);
  const pillars = cmsPillars.length > 0 ? cmsPillars : FALLBACK_PILLARS;

  const cmsPhases = asRecordArray<{ phase?: string; status?: string; scope?: string }>(
    roadmap?.items
  );
  const roadmapPhases = cmsPhases.length > 0 ? cmsPhases : FALLBACK_ROADMAP;

  const cmsGhgSteps = asRecordArray<{ step?: string; detail?: string }>(assurance?.items);
  const ghgSteps = cmsGhgSteps.length > 0 ? cmsGhgSteps : FALLBACK_GHG_STEPS;

  const highlightedPrograms = useMemo(() => {
    const prioritySlugs = [
      'ifrs-s1-s2-sustainability-reporting-preparers',
      'scope-1-2-ghg-emissions-accounting-lab',
      'limited-assurance-issa-5000-readiness-auditors',
    ];
    const matched = prioritySlugs
      .map((s) => programs.find((p) => p.slug === s))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
    if (matched.length >= 3) return matched.slice(0, 3);
    const remaining = programs.filter((p) => !matched.includes(p));
    return [...matched, ...remaining].slice(0, 3);
  }, [programs]);

  const highlightedServices = useMemo(() => {
    const prioritySlugs = [
      'esg-sustainability-reporting-ifrs-s1-s2',
      'scope-1-2-ghg-accounting-transparency',
      'limited-assurance-audit-readiness',
    ];
    const matched = prioritySlugs
      .map((s) => services.find((svc) => svc.slug === s))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
    if (matched.length >= 3) return matched.slice(0, 3);
    const remaining = services.filter((s) => !matched.includes(s));
    return [...matched, ...remaining].slice(0, 3);
  }, [services]);

  const glossaryAccordionItems = useMemo<AccordionItem[]>(
    () =>
      GLOSSARY_ENTRIES.map((entry) => ({
        id: entry.id,
        title: entry.term,
        meta: entry.category,
        content: <p className="leading-relaxed text-slate-700">{entry.definition}</p>,
      })),
    []
  );

  // Track active TOC section cleanly via IntersectionObserver (no scroll-event layout reads)
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const elements = TOC_ITEMS.map((item) => document.getElementById(item.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveSectionId(visible[0].target.id);
        }
      },
      { rootMargin: '-18% 0px -65% 0px', threshold: 0 }
    );

    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  usePageSeo({
    title: 'ESG Hub & Ghana ICAG IFRS S1/S2 Roadmap',
    description:
      overview?.subtitle ||
      'Authoritative Environmental, Social, and Governance guidance, Ghana ICAG IFRS S1 and S2 mandatory 2027 and 2028 adoption roadmap, Scope 1 and 2 GHG preparation, and ISSA 5000 limited assurance readiness.',
    path: '/esg',
    image: overview?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/services/esg.webp`,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: overview?.title || 'ESG & Sustainability Reporting Hub',
        url: 'https://tslsustainability.com/esg',
        description:
          overview?.subtitle ||
          'Ghana ICAG IFRS S1 and S2 adoption roadmap, Scope 1 and 2 GHG guidance, and ISSA 5000 limited assurance reference.',
      },
      {
        '@context': 'https://schema.org',
        '@type': 'DefinedTermSet',
        name: 'TSL Sustainability ESG & IFRS S1/S2 Reporting Glossary',
        hasDefinedTerm: GLOSSARY_ENTRIES.map((g) => ({
          '@type': 'DefinedTerm',
          name: g.term,
          description: g.definition,
        })),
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
            name: 'ESG Hub',
            item: 'https://tslsustainability.com/esg',
          },
        ],
      },
    ],
  });

  const pillarIcons = [Leaf, Users, Scale];

  return (
    <>
      <PageHero
        eyebrow={heroSource?.eyebrow || 'ESG Knowledge Centre'}
        title={heroSource?.title || 'ESG & Sustainability Reporting Hub'}
        lede={
          heroSource?.subtitle ||
          'Authoritative guidance on Environmental, Social, and Governance pillars, Ghana’s ICAG IFRS S1 and S2 roadmap, Scope 1 and 2 GHG inventories, and ISSA 5000 limited assurance.'
        }
        mediaUrl={heroSource?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/services/esg.webp`}
        mediaAlt={heroSource?.media_alt || 'Environmental, Social and Governance reporting framework'}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'ESG Hub' }]}
        actions={
          heroPrimaryCta || heroSecondaryCta ? (
            <>
              {heroPrimaryCta ? (
                <ButtonLink
                  to={heroPrimaryCta.url}
                  external={heroPrimaryCta.external}
                  variant="inverse"
                  size="lg"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {heroPrimaryCta.label}
                </ButtonLink>
              ) : null}
              {heroSecondaryCta ? (
                <ButtonLink
                  to={heroSecondaryCta.url}
                  external={heroSecondaryCta.external}
                  variant="ghost"
                  size="lg"
                  className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  {heroSecondaryCta.label}
                </ButtonLink>
              ) : null}
            </>
          ) : undefined
        }
      />

      <Section tone="plain" padding="md" container="default">
        {/* Compact In-Page Navigation for Mobile & Tablet */}
        <nav
          aria-label="On this page"
          className="mb-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] lg:hidden"
        >
          <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
            On This Page
          </p>
          <ol role="list" className="mt-3 flex flex-wrap gap-2">
            {TOC_ITEMS.map((item) => {
              const active = activeSectionId === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={`#${item.id}`}
                    aria-current={active ? 'location' : undefined}
                    className={`inline-flex min-h-11 items-center rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0C6460]/40 hover:text-[#0C6460]'
                    }`}
                  >
                    {item.label}
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Sticky Desktop Table of Contents */}
          <aside className="hidden lg:sticky lg:top-24 lg:col-span-3 lg:block lg:self-start">
            <nav
              aria-label="ESG Hub sections"
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)]"
            >
              <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                Contents
              </p>
              <ol role="list" className="mt-4 space-y-1 border-l border-slate-200">
                {TOC_ITEMS.map((item, idx) => {
                  const active = activeSectionId === item.id;
                  return (
                    <li key={item.id}>
                      <a
                        href={`#${item.id}`}
                        aria-current={active ? 'location' : undefined}
                        className={`-ml-px flex min-h-11 items-center gap-2.5 border-l-2 py-2 pl-4 text-sm transition-colors ${
                          active
                            ? 'border-[#0C6460] font-semibold text-[#024526]'
                            : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                        }`}
                      >
                        <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span>{item.label}</span>
                      </a>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-6 border-t border-slate-100 pt-5">
                <p className="text-xs font-semibold text-slate-900">
                  Preparing for 2027 Compliance?
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {nextUpcomingWorkshop
                    ? `Explore ${nextUpcomingWorkshop.title}.`
                    : 'Review upcoming TSL Academy executive workshops and cohort dates.'}
                </p>
                <ButtonLink
                  to={upcomingWorkshopUrl}
                  variant="primary"
                  size="sm"
                  className="mt-3 w-full justify-center"
                >
                  {nextUpcomingWorkshop ? 'Workshop Details' : 'View Events Calendar'}
                </ButtonLink>
              </div>
            </nav>
          </aside>

          {/* Main Authoritative Reference Column */}
          <div className="min-w-0 space-y-16 lg:col-span-9">
            {loading && !overview && !roadmap ? (
              <div className="space-y-6">
                <Skeleton variant="line" count={5} />
                <Skeleton variant="card" count={3} />
              </div>
            ) : null}

            {/* Section 1: Three ESG Pillars */}
            <section id="three-pillars" aria-labelledby="three-pillars-heading" className="scroll-mt-28">
              <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                Foundational Framework
              </p>
              <h2
                id="three-pillars-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
              >
                Environmental, Social &amp; Governance Pillars
              </h2>

              <Prose className="mt-4">
                <p>
                  {overview?.body ||
                    'Environmental, Social, and Governance (ESG) discipline is transitioning from voluntary corporate responsibility narratives to investor-grade financial disclosure. Under the International Sustainability Standards Board (ISSB) framework adopted by the Institute of Chartered Accountants, Ghana (ICAG), entities must disclose material sustainability-related risks and opportunities alongside financial statements.'}
                </p>
              </Prose>

              <div className="mt-8 grid gap-5 md:grid-cols-3">
                {pillars.map((item, idx) => {
                  const Icon = pillarIcons[idx % pillarIcons.length];
                  return (
                    <Card key={`${item.pillar}-${idx}`} tone="plain" padding="md">
                      <IconBadge
                        icon={<Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                        tone="teal"
                        size="md"
                      />
                      <h3 className="mt-4 text-lg font-bold text-slate-900">{item.pillar}</h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                        {item.summary}
                      </p>
                    </Card>
                  );
                })}
              </div>
            </section>

            {/* Section 2: Ghana ICAG Phased Adoption Roadmap */}
            <section
              id="icag-roadmap"
              aria-labelledby="icag-roadmap-heading"
              className="scroll-mt-28 border-t border-slate-200 pt-14"
            >
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div className="max-w-2xl min-w-0">
                  <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                    {roadmap?.eyebrow || 'Regulatory Compliance Timeline'}
                  </p>
                  <h2
                    id="icag-roadmap-heading"
                    className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
                  >
                    {roadmap?.title || 'Ghana ICAG IFRS S1 & S2 Phased Adoption Roadmap'}
                  </h2>
                </div>
                {roadmapCta ? (
                  <ButtonLink
                    to={roadmapCta.url}
                    external={roadmapCta.external}
                    variant="primary"
                    size="sm"
                    iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {roadmapCta.label}
                  </ButtonLink>
                ) : null}
              </div>

              <Prose className="mt-4">
                <p>
                  {roadmap?.body ||
                    'The Institute of Chartered Accountants, Ghana (ICAG) established a phased adoption framework for IFRS S1 and IFRS S2 to align Ghanaian reporting entities with international capital-market expectations.'}
                </p>
              </Prose>

              {/* Visual Phase Progression Bar */}
              <ol
                role="list"
                aria-label="Phased adoption sequence"
                className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
              >
                {roadmapPhases.map((row, idx) => (
                  <li
                    key={`timeline-${row.phase}-${idx}`}
                    className={`rounded-xl border p-4 ${
                      idx === 1
                        ? 'border-amber-300 bg-amber-50/70'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <span className="font-mono text-[11px] font-bold text-[#0C6460] tabular-nums">
                      Phase {String(idx + 1).padStart(2, '0')}
                    </span>
                    <p className="mt-1 font-display text-sm font-bold text-slate-900 tabular-nums">
                      {row.phase}
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-600">{row.status}</p>
                  </li>
                ))}
              </ol>

              {/* Accessible Responsive Data Table (Container-Query Mobile Stacking) */}
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="icag-roadmap-caption"
                data-stack-mobile="true"
                className="table-wrapper mt-6 shadow-[var(--shadow-xs)]"
              >
                <table>
                  <caption
                    id="icag-roadmap-caption"
                    className="border-b border-slate-200 bg-white px-5 py-3.5 text-left text-sm font-bold text-slate-900"
                  >
                    Institute of Chartered Accountants, Ghana (ICAG) IFRS&nbsp;S1 &amp; S2
                    Implementation Schedule
                  </caption>
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs font-bold tracking-wider text-slate-600 uppercase">
                      <th scope="col" className="px-5 py-3.5">
                        Effective Period
                      </th>
                      <th scope="col" className="px-5 py-3.5">
                        Regulatory Milestone
                      </th>
                      <th scope="col" className="px-5 py-3.5">
                        Covered Entities &amp; Expectations
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-sm">
                    {roadmapPhases.map((row, idx) => (
                      <tr key={`${row.phase}-${idx}`} className="bg-white">
                        <th
                          scope="row"
                          className="px-5 py-4 text-left font-bold whitespace-nowrap text-[#024526] tabular-nums"
                        >
                          <span className="inline-flex items-center gap-2">
                            <CalendarClock
                              className="h-4 w-4 shrink-0 text-[#0C6460]"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>{row.phase}</span>
                          </span>
                        </th>
                        <td data-label="Milestone" className="px-5 py-4 font-semibold text-slate-900">
                          <Badge
                            label={row.status || 'Phase'}
                            tone={idx === 1 ? 'amber' : idx === 3 ? 'teal' : 'emerald'}
                          />
                        </td>
                        <td data-label="Scope" className="px-5 py-4 leading-relaxed text-slate-700">
                          {row.scope}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 2b: Interactive Ghana ICAG IFRS S1 & S2 Readiness Checker */}
            <section
              id="readiness-checker"
              aria-labelledby="readiness-checker-heading"
              className="scroll-mt-28 border-t border-slate-200 pt-14"
            >
              <IfrsReadinessChecker />
            </section>

            {/* Section 3: Scope 1 & 2 GHG Accounting and ISSA 5000 Limited Assurance */}
            <section
              id="ghg-and-assurance"
              aria-labelledby="ghg-assurance-heading"
              className="scroll-mt-28 border-t border-slate-200 pt-14"
            >
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>{assurance?.eyebrow || 'Technical Readiness'}</span>
              </p>
              <h2
                id="ghg-assurance-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
              >
                {assurance?.title ||
                  'Scope 1 & 2 GHG Accounting and ISSA 5000 Limited Assurance Readiness'}
              </h2>

              <div className="mt-5 grid gap-8 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-7">
                  <Prose>
                    <p>
                      {assurance?.body ||
                        'IFRS S2 requires entities to disclose absolute gross Scope 1 (direct emissions from owned or controlled sources such as standby generators, fleet vehicles, and industrial combustion) and Scope 2 (indirect emissions from purchased electricity) greenhouse gas emissions measured in accordance with the GHG Protocol. Because limited assurance under ISSA 5000 requires traceable evidence, organizations must establish boundary definitions, emission factor registers, and sign-off controls early.'}
                    </p>
                    <p>
                      In Ghana, practical Scope&nbsp;1 baselines typically aggregate diesel
                      consumption across branch or factory standby generators alongside
                      company-operated fleets, while Scope&nbsp;2 records reconcile grid electricity
                      usage from ECG, NEDCo, or bulk-supply invoices across owned and leased
                      facilities. Retaining original receipts and recording conversion factors
                      during the first reporting cycle reduces remediation effort before mandatory
                      Year&nbsp;2 external assurance under ISSA&nbsp;5000.
                    </p>
                  </Prose>
                </div>

                <div className="min-w-0 lg:col-span-5">
                  <MediaFrame
                    src={
                      assurance?.media_url ||
                      `${TSL_STORAGE_PUBLIC_BASE}/services/about-15.webp`
                    }
                    alt={
                      assurance?.media_alt ||
                      'Technical specialists reviewing sustainability disclosure tables in Accra'
                    }
                    ratio="4/3"
                    width={640}
                    height={480}
                    caption="Technical working session examining greenhouse gas inventory boundaries and pre-assurance documentation."
                  />
                </div>
              </div>

              <ol role="list" className="mt-8 grid gap-4 sm:grid-cols-2">
                {ghgSteps.map((step, idx) => (
                  <li
                    key={`${step.step}-${idx}`}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)]"
                  >
                    <span className="font-mono text-xs font-bold text-[#0C6460] tabular-nums">
                      Step {String(idx + 1).padStart(2, '0')}
                    </span>
                    <h3 className="mt-2 text-base font-bold text-slate-900">
                      {(step.step || '').replace(/^\d+\.\s*/, '')}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">{step.detail}</p>
                  </li>
                ))}
              </ol>

              <div className="mt-6 flex flex-wrap gap-3">
                {assuranceCta ? (
                  <ButtonLink
                    to={assuranceCta.url}
                    external={assuranceCta.external}
                    variant="primary"
                    iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {assuranceCta.label}
                  </ButtonLink>
                ) : null}
                <ButtonLink
                  to="/services/limited-assurance-audit-readiness"
                  variant="secondary"
                >
                  ISSA 5000 Pre-Assurance Advisory
                </ButtonLink>
              </div>
            </section>

            {/* Section 4: Standards & Reporting Glossary Accordion */}
            <section
              id="glossary"
              aria-labelledby="glossary-heading"
              className="scroll-mt-28 border-t border-slate-200 pt-14"
            >
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Reference Definitions</span>
              </p>
              <h2
                id="glossary-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
              >
                ESG, ISSB &amp; Ghana Reporting Glossary
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600 sm:text-base">
                Standard definitions used across Ghanaian regulatory notices, IFRS&nbsp;S1 and
                IFRS&nbsp;S2 preparation clinics, and limited assurance engagements.
              </p>

              <Accordion
                items={glossaryAccordionItems}
                allowExpandAll
                ariaLabel="ESG and IFRS reporting glossary terms"
                className="mt-6"
              />
            </section>

            {/* Section 5: Related Academy Programmes & Advisory CTA */}
            <section
              id="programmes-and-advisory"
              aria-labelledby="related-work-heading"
              className="scroll-mt-28 border-t border-slate-200 pt-14"
            >
              <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                Implementation Support
              </p>
              <h2
                id="related-work-heading"
                className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
              >
                Related <span translate="no">TSL Academy</span> Programmes &amp; Advisory Practices
              </h2>

              {highlightedPrograms.length > 0 ? (
                <div className="mt-7">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-bold tracking-wider text-slate-700 uppercase">
                      <GraduationCap
                        className="h-4 w-4 text-[#0C6460]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Executive Programmes</span>
                    </h3>
                    <Link
                      to="/academy"
                      className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-[#0C6460] underline-offset-4 hover:underline"
                    >
                      View Full Catalogue
                    </Link>
                  </div>

                  <div className="mt-4 grid gap-4 md:grid-cols-3">
                    {highlightedPrograms.map((prog) => (
                      <Card
                        key={prog.id}
                        hoverable
                        padding="md"
                        footer={
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-sm font-bold text-[#024526] tabular-nums">
                              {formatCurrency(prog.standard_fee, prog.currency)}
                            </span>
                            <Link
                              to={`/academy/${prog.slug}`}
                              className="inline-flex min-h-11 items-center gap-1 px-2 text-xs font-semibold text-[#0C6460] hover:text-[#024526]"
                            >
                              Syllabus
                              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Link>
                          </div>
                        }
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {prog.code ? (
                            <span className="font-mono text-[11px] font-semibold text-[#0C6460]">
                              {prog.code}
                            </span>
                          ) : null}
                          <Badge label={formatDeliveryMode(prog.delivery_mode)} tone="slate" />
                        </div>
                        <h4 className="mt-2.5 text-base leading-snug font-bold text-slate-900">
                          <Link to={`/academy/${prog.slug}`} className="hover:text-[#0C6460]">
                            {prog.title}
                          </Link>
                        </h4>
                        {prog.duration_label ? (
                          <p className="mt-2 text-xs text-slate-600">{prog.duration_label}</p>
                        ) : null}
                      </Card>
                    ))}
                  </div>
                </div>
              ) : null}

              {highlightedServices.length > 0 ? (
                <div className="mt-8">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold tracking-wider text-slate-700 uppercase">
                      Advisory Practices
                    </h3>
                    <Link
                      to="/services"
                      className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-[#0C6460] underline-offset-4 hover:underline"
                    >
                      All Services
                    </Link>
                  </div>

                  <div className="mt-4 grid gap-4 md:grid-cols-3">
                    {highlightedServices.map((svc) => (
                      <Card
                        key={svc.id}
                        hoverable
                        padding="sm"
                        footer={
                          <Link
                            to={`/services/${svc.slug}`}
                            className="inline-flex min-h-11 items-center gap-1 text-xs font-semibold text-[#0C6460] hover:text-[#024526]"
                          >
                            View Practice
                            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          </Link>
                        }
                      >
                        <div className="flex items-center gap-2.5">
                          <IconBadge
                            icon={<ServiceIcon name={svc.icon_name || svc.title} className="h-4 w-4" />}
                            tone="teal"
                            size="sm"
                          />
                          <h4 className="text-sm font-bold text-slate-900">
                            <Link to={`/services/${svc.slug}`} className="hover:text-[#0C6460]">
                              {svc.title}
                            </Link>
                          </h4>
                        </div>
                        {svc.summary ? (
                          <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-slate-600">
                            {svc.summary}
                          </p>
                        ) : null}
                      </Card>
                    ))}
                  </div>
                </div>
              ) : null}

              {showCtaSection ? (
                <div className="mt-10">
                  <CtaBand
                    eyebrow={ctaSection?.eyebrow || 'Advisory & Pre-Assurance'}
                    title={ctaSection?.title || 'Request an IFRS S1 & S2 Readiness Assessment'}
                    lede={
                      ctaSection?.subtitle ||
                      ctaSection?.body ||
                      'Discuss your entity’s ICAG classification, Scope 1 and 2 emissions inventory boundaries, or ISSA 5000 pre-assurance schedule with our Accra advisory team.'
                    }
                    tone="forest"
                    primaryAction={
                      ctaPrimary ? (
                        <ButtonLink
                          to={ctaPrimary.url}
                          external={ctaPrimary.external}
                          variant="inverse"
                          size="lg"
                          iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                        >
                          {ctaPrimary.label}
                        </ButtonLink>
                      ) : undefined
                    }
                    secondaryAction={
                      ctaSecondary ? (
                        <ButtonLink
                          to={ctaSecondary.url}
                          external={ctaSecondary.external}
                          variant="ghost"
                          size="lg"
                          className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                        >
                          {ctaSecondary.label}
                        </ButtonLink>
                      ) : undefined
                    }
                  />
                </div>
              ) : null}

              <Suspense fallback={null}>
                <AdCampaignEngine placement="inline_banner" />
              </Suspense>
            </section>
          </div>
        </div>
      </Section>
    </>
  );
}
