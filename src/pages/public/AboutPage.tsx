import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  Compass,
  Eye,
  FileDown,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Quote,
  ShieldCheck,
  Target,
  Users,
} from 'lucide-react';
import {
  LeadershipProfileDialog,
  TeamMemberPortrait,
  type LeadershipMember,
} from '../../components/sections/core/LeadershipProfileDialog';
import {
  PartnerSpotlightDialog,
  PartnersSponsorsSection,
} from '../../components/sections/PartnersSponsorsSection';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CtaBand,
  IconBadge,
  MediaFrame,
  PageHero,
  Prose,
  Section,
  SectionHeader,
  Stat,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { resolveCmsCta, safeCmsHref } from '../../lib/cmsSafety';
import { asRecordArray, normalizePhoneHref } from '../../lib/format';
import { normalizeGhanaPostGps } from '../../lib/ghanaPostGps';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { buildOrganizationJsonLd, usePageSeo } from '../../lib/seo';

interface GuidingBlock {
  title: string;
  body: string;
}

interface CommitmentPillar {
  title: string;
  description: string;
}

const DEFAULT_LEADERSHIP_TEAM: LeadershipMember[] = [
  {
    name: 'Dr. Ing. Shelter Lotsu',
    role: 'Founder & CEO, TSL Sustainability Ltd.',
    photo_url: `${TSL_STORAGE_PUBLIC_BASE}/team/dr-lotsu.webp`,
    bio: 'Founder & CEO of TSL Sustainability Ltd. and ESG & Sustainability specialist guiding boards, executives, and institutions across Africa in integrating ESG into business models, sustainability reporting, and climate investment strategy.',
  },
  {
    name: 'Mr. Henry Lotsu',
    role: 'Chief Financial Officer',
    photo_url: null,
    bio: 'Leads financial stewardship, institutional governance, and commercial resource strategy across TSL Sustainability advisory mandates, TSL Academy programmes, and impact financing engagements.',
  },
  {
    name: 'Mr. Dyson Jumpah',
    role: 'Chief Compliance Officer',
    photo_url: null,
    bio: 'Oversees regulatory compliance, ethics, corporate governance frameworks, and institutional assurance controls aligned with national and international sustainability disclosure requirements.',
  },
  {
    name: 'Dr. Alemu H. Girmisso',
    role: '(Fractional) Chief Operating Officer',
    photo_url: null,
    bio: 'Guides operational execution, pan-African programme delivery, and organizational scale across TSL Sustainability consulting engagements, training cohorts, and strategic partnerships.',
  },
  {
    name: 'Mr. Paul K. Ocran',
    role: 'ESG Specialist',
    photo_url: null,
    bio: 'Supports organizations with ESG maturity diagnostics, sustainability materiality assessments, framework alignment, and technical reporting readiness across African markets.',
  },
  {
    name: 'Mr. Emmanuel Zinsu',
    role: 'ESG & Sustainability Expert',
    photo_url: null,
    bio: 'Advises corporate and industrial clients on environmental management, greenhouse gas transparency, climate risk mitigation, and international sustainability reporting implementation.',
  },
  {
    name: 'Angel Mgawe',
    role: 'ESG & Sustainability Expert',
    photo_url: null,
    bio: 'Delivers technical ESG advisory, stakeholder engagement, social impact programming, and sustainability capacity building for African enterprises and institutional partners.',
  },
  {
    name: 'Ms. Abiba Umar',
    role: 'Executive Assistant',
    photo_url: `${TSL_STORAGE_PUBLIC_BASE}/team/abiba.webp`,
    email: 'u.abiba@tslsustainability.com',
    bio: 'Coordinates executive office operations, client advisory correspondence, TSL Academy workshop enquiries, participant nominations, and stakeholder engagement across TSL Sustainability programmes.',
  },
];

function getOrganizationInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['of', 'and', 'the', 'for', 'in'].includes(w.toLowerCase()));
  if (words.length === 0) return 'TSL';
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
}

const FALLBACK_FOUNDER_PARAGRAPHS = [
  'Across Africa, sustainability is no longer a peripheral compliance conversation—it is a defining driver of corporate resilience, capital access, and long-term prosperity. At TSL Sustainability Ltd., we believe that tomorrow’s prosperity is built through today’s responsibility.',
  'We founded TSL Sustainability as an indigenous African ESG advisory and capacity-building institution to bridge global disclosure standards—such as IFRS S1 and S2, GRI Standards, EU Taxonomy, and the UN Sustainable Development Goals—with practical, locally grounded execution.',
  'Through our advisory mandates, TSL Academy executive programmes, regional summits, and climate action financing platforms, we work alongside boards, regulators, financial institutions, and industry pioneers to embed measurable environmental, social, and governance discipline into everyday decision-making.',
];

const DEFAULT_VISION =
  'To be Africa’s most trusted and innovative ESG consulting firm, driving sustainable business transformation, fostering transparency, and advancing a resilient and equitable future.';

const DEFAULT_MISSION =
  'To empower organizations to integrate Environmental, Social, Governance (ESG) principles into their strategy and operations, fostering transparency, resilience, and sustainable growth that align with global standards while advancing Africa’s development aspirations.';

const DEFAULT_WHO_WE_ARE =
  'TSL Sustainability Ltd. is a distinguished indigenous ESG consulting and executive training firm operating across Africa from our Accra headquarters. We align corporate strategy, reporting, and capacity building with IFRS S1 & S2, GRI Standards, EU Taxonomy, and the UN Sustainable Development Goals (SDGs), going beyond consultancy to build enduring institutional resilience.';

const DEFAULT_OUR_APPROACH =
  'Every engagement combines international technical rigor with deep African market insight—linking board oversight directly to operational controls, verifiable metrics, and ICAG’s phased IFRS S1 & S2 and ISSA 5000 assurance roadmap rather than standalone narrative reporting.';

const DEFAULT_COMMITMENT_PILLARS: CommitmentPillar[] = [
  {
    title: 'Institutional Capacity Building',
    description:
      'Equipping boards, executives, and technical practitioners with durable ESG governance and reporting competence.',
  },
  {
    title: 'Transparency & Accountability',
    description:
      'Advancing corporate disclosures to audit-ready, investor-grade IFRS S1 & S2, GRI, and limited assurance standards.',
  },
  {
    title: 'Sustainable & Climate Finance Access',
    description:
      'Structuring decision-useful ESG metrics and bankable initiatives that attract green and impact capital.',
  },
  {
    title: 'Global & National Goal Alignment',
    description:
      'Connecting organizational leadership directly to national transition plans and the UN Sustainable Development Goals.',
  },
];

function parseMissionApproachItems(rawItems: unknown): {
  vision: string;
  mission: string;
  whoWeAre: string;
  whatWeDo: string | null;
  ourApproach: string;
  commitments: CommitmentPillar[];
} {
  const items = asRecordArray<Record<string, unknown>>(rawItems);

  let vision = '';
  let mission = '';
  let whoWeAre = '';
  let whatWeDo: string | null = null;
  let ourApproach = '';
  const commitments: CommitmentPillar[] = [];

  for (const item of items) {
    const keyText = String(item.key ?? item.kind ?? item.type ?? item.category ?? '').toLowerCase();
    const title = String(item.title ?? item.label ?? item.heading ?? item.name ?? '').trim();
    const titleLower = title.toLowerCase();
    const body = String(
      item.description ?? item.body ?? item.summary ?? item.text ?? item.content ?? ''
    ).trim();

    if (keyText.includes('vision') || titleLower === 'our vision' || titleLower === 'vision') {
      if (body) vision = body;
      continue;
    }
    if (keyText.includes('mission') || titleLower === 'our mission' || titleLower === 'mission') {
      if (body) mission = body;
      continue;
    }
    if (keyText.includes('who_we_are') || titleLower.includes('who we are')) {
      if (body) whoWeAre = body;
      continue;
    }
    if (keyText.includes('what_we_do') || titleLower.includes('what we do')) {
      if (body) whatWeDo = body;
      continue;
    }
    if (keyText.includes('approach') || titleLower.includes('our approach') || titleLower === 'approach') {
      if (body) ourApproach = body;
      continue;
    }

    const nestedPoints = item.pillars ?? item.points ?? item.items ?? item.sub_items ?? item.bullets;
    if (
      (keyText.includes('commitment') || titleLower.includes('commitment')) &&
      Array.isArray(nestedPoints)
    ) {
      for (const entry of nestedPoints) {
        if (typeof entry === 'string' && entry.trim()) {
          commitments.push({ title: entry.trim(), description: '' });
        } else if (entry && typeof entry === 'object') {
          const rec = entry as Record<string, unknown>;
          const pTitle = String(rec.title ?? rec.label ?? rec.name ?? '').trim();
          const pDesc = String(rec.description ?? rec.summary ?? rec.body ?? rec.text ?? '').trim();
          if (pTitle || pDesc) {
            commitments.push({ title: pTitle || pDesc, description: pTitle ? pDesc : '' });
          }
        }
      }
      continue;
    }

    if (keyText.includes('commitment') || keyText.includes('pillar') || (title && body)) {
      commitments.push({ title: title || 'Our Commitment', description: body });
    }
  }

  return {
    vision: vision || DEFAULT_VISION,
    mission: mission || DEFAULT_MISSION,
    whoWeAre: whoWeAre || DEFAULT_WHO_WE_ARE,
    whatWeDo,
    ourApproach: ourApproach || DEFAULT_OUR_APPROACH,
    commitments: commitments.length > 0 ? commitments : DEFAULT_COMMITMENT_PILLARS,
  };
}

function splitParagraphs(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

export function AboutPage() {
  const { settings, contactVisibility, teamMembers, partnersSponsors, getSection, isSectionVisible } =
    useCms();
  const [selectedMember, setSelectedMember] = useState<LeadershipMember | null>(null);
  const [mediaSpotlightIndex, setMediaSpotlightIndex] = useState<number | null>(null);
  const [failedMediaLogos, setFailedMediaLogos] = useState<Record<string, string>>({});
  const companyProfilePdfUrl = safeCmsHref(settings.company_profile_pdf_url, null);

  const heroSection = getSection('about', 'hero');
  const overview = getSection('about', 'overview');
  const founderSection = getSection('about', 'founder_message');
  const missionApproach = getSection('about', 'mission_approach');
  const teamSection = getSection('about', 'team');
  const academyLinkSection = getSection('about', 'academy_link');
  const ctaSection = getSection('about', 'cta');
  const reasonsSection = getSection('home', 'partner_reasons');
  const academySection = getSection('home', 'academy_overview');

  const heroSource = heroSection ?? overview;
  const heroPrimaryCta = resolveCmsCta(heroSource, 'primary', {
    label: 'Explore Our Services',
    url: '/services',
  });
  const heroSecondaryCta = resolveCmsCta(heroSource, 'secondary', {
    label: 'Contact Our Office',
    url: '/contact',
  });
  const academySource = academyLinkSection ?? academySection;
  const academyPrimaryCta = resolveCmsCta(academySource, 'primary', {
    label: 'Explore TSL Academy',
    url: '/academy',
  });
  const academySecondaryCta = resolveCmsCta(academySource, 'secondary', {
    label: 'Verify a Certificate',
    url: '/verify',
  });
  const ctaPrimary = resolveCmsCta(ctaSection, 'primary', {
    label: 'Contact TSL Sustainability',
    url: '/contact',
  });
  const ctaSecondary = resolveCmsCta(ctaSection, 'secondary', {
    label: 'Browse Advisory Services',
    url: '/services',
  });

  const showFounderSection = isSectionVisible('about', 'founder_message');
  const showMissionApproach = isSectionVisible('about', 'mission_approach');
  const showTeamSection = isSectionVisible('about', 'team');
  const showPartnersSection = isSectionVisible('about', 'partners_and_ecosystem');
  const showAcademyLink = isSectionVisible('about', 'academy_link');
  const showCtaSection = isSectionVisible('about', 'cta');

  // Visibility-gated official contacts
  const visibleAddress = contactVisibility.show_address ? settings.address?.trim() || '' : '';
  const visibleGhanaPostGps = contactVisibility.show_ghana_post_gps
    ? normalizeGhanaPostGps(settings.ghana_post_gps)
    : '';
  const visiblePhones = Array.from(
    new Set(
      [
        contactVisibility.show_support_phone ? settings.support_phone?.trim() : '',
        contactVisibility.show_secondary_phone ? settings.secondary_phone?.trim() : '',
        contactVisibility.show_tertiary_phone ? settings.tertiary_phone?.trim() : '',
      ].filter((p): p is string => Boolean(p))
    )
  );
  const visibleEmail = contactVisibility.show_email ? settings.primary_email?.trim() || '' : '';
  const academyEmailRaw =
    settings.social_links &&
    typeof settings.social_links === 'object' &&
    typeof (settings.social_links as Record<string, unknown>).academy_contact_email === 'string'
      ? String((settings.social_links as Record<string, unknown>).academy_contact_email).trim()
      : 'u.abiba@tslsustainability.com';
  const visibleAcademyEmail =
    contactVisibility.show_email &&
    academyEmailRaw &&
    academyEmailRaw.toLowerCase() !== visibleEmail.toLowerCase()
      ? academyEmailRaw
      : '';

  const fallbackOverviewFacts = [
    ...(visibleAddress
      ? [{ label: 'Headquarters', value: visibleAddress }]
      : []),
    ...(visibleGhanaPostGps
      ? [{ label: 'GhanaPostGPS', value: visibleGhanaPostGps }]
      : []),
    { label: 'Academy Accreditation', value: 'ISSB Training Partner' },
    {
      label: 'Core Focus',
      value: 'ESG Advisory, IFRS S1 & S2, GRI, EU Taxonomy, GHG Accounting & ISSA 5000 Readiness',
    },
    ...(visibleEmail || visiblePhones.length > 0
      ? [
          {
            label: 'Contact Desk',
            value: [visibleEmail, visiblePhones[0]].filter(Boolean).join(' | '),
          },
        ]
      : []),
  ];

  const cmsOverviewFacts = asRecordArray<{ label?: string; value?: string }>(overview?.items)
    .map((fact) => {
      const label = (fact.label ?? '').toLowerCase();
      if (label.includes('headquarter') || label.includes('address')) {
        return visibleAddress ? { ...fact, value: visibleAddress } : null;
      }
      if (label.includes('gps')) {
        return visibleGhanaPostGps ? { ...fact, value: visibleGhanaPostGps } : null;
      }
      if (label.includes('contact') || label.includes('phone') || label.includes('email')) {
        const contactSummary = [visibleEmail, ...visiblePhones].filter(Boolean).join(' · ');
        return contactSummary ? { ...fact, value: contactSummary } : null;
      }
      return fact;
    })
    .filter((fact): fact is { label?: string; value?: string } => Boolean(fact));

  if (
    cmsOverviewFacts.length > 0 &&
    visibleGhanaPostGps &&
    !cmsOverviewFacts.some((f) => (f.label ?? '').toLowerCase().includes('gps'))
  ) {
    cmsOverviewFacts.splice(1, 0, { label: 'GhanaPostGPS', value: visibleGhanaPostGps });
  }
  const overviewFacts = cmsOverviewFacts.length > 0 ? cmsOverviewFacts : fallbackOverviewFacts;

  const cmsTeam = asRecordArray<LeadershipMember & Record<string, unknown>>(teamSection?.items);
  const liveDbTeam: LeadershipMember[] = teamMembers.map((m) => ({
    name: m.full_name,
    role: m.role_title,
    photo_url: m.photo_url,
    bio: m.bio ?? undefined,
    email: m.email ?? undefined,
    focus_areas: m.credentials ? [m.credentials] : undefined,
  }));
  const team: LeadershipMember[] =
    liveDbTeam.length > 0 ? liveDbTeam : cmsTeam.length > 0 ? cmsTeam : DEFAULT_LEADERSHIP_TEAM;

  const founderItems = asRecordArray<{ label?: string; value?: string; name?: string; role?: string }>(
    founderSection?.items
  );
  const founderSignatoryName =
    founderItems.find((i) => i.name)?.name ||
    founderItems.find((i) => (i.label ?? '').toLowerCase().includes('author'))?.value ||
    'Dr. Ing. Shelter Lotsu';
  const founderSignatoryRole =
    founderItems.find((i) => i.role)?.role ||
    founderItems.find((i) => (i.label ?? '').toLowerCase().includes('position'))?.value ||
    'Founder & CEO, TSL Sustainability Ltd.';
  const founderMotto =
    founderItems.find((i) => (i.label ?? '').toLowerCase().includes('motto'))?.value || '';

  const rawFounderParagraphs = splitParagraphs(founderSection?.body);
  const cleanedFounderParagraphs = rawFounderParagraphs.filter((paragraph, idx) => {
    if (idx !== rawFounderParagraphs.length - 1) return true;
    const normalized = paragraph.toLowerCase();
    return !(
      normalized.startsWith(founderSignatoryName.toLowerCase()) &&
      paragraph.length < 140
    );
  });
  const founderParagraphs =
    cleanedFounderParagraphs.length > 0 ? cleanedFounderParagraphs : FALLBACK_FOUNDER_PARAGRAPHS;

  const guiding = parseMissionApproachItems(missionApproach?.items);
  const missionLede =
    missionApproach?.subtitle &&
    missionApproach.subtitle.trim().toLowerCase() !== guiding.vision.trim().toLowerCase()
      ? missionApproach.subtitle
      : 'Guided by global sustainability standards—IFRS S1 & S2, GRI Standards, EU Taxonomy, and the UN Sustainable Development Goals—tailored for Africa’s economic realities.';
  const narrativeCards: GuidingBlock[] = [
    { title: 'Who We Are', body: guiding.whoWeAre },
    ...(guiding.whatWeDo ? [{ title: 'What We Do', body: guiding.whatWeDo }] : []),
    { title: 'Our Approach', body: guiding.ourApproach },
  ];

  // Live admin-backed Press & Broadcast media partners (hides section automatically when all turned off)
  const liveMediaPartners = useMemo(
    () =>
      partnersSponsors
        .filter((p) => p.category === 'media_partner' && p.is_published !== false)
        .sort((a, b) => (a.display_order ?? 999) - (b.display_order ?? 999) || a.name.localeCompare(b.name)),
    [partnersSponsors]
  );

  const hasOfficeLocationCard = Boolean(visibleAddress || visibleGhanaPostGps);
  const hasPhoneCard = visiblePhones.length > 0;
  const hasEmailCard = Boolean(visibleEmail || visibleAcademyEmail);
  const officeCardCount = [hasOfficeLocationCard, hasPhoneCard, hasEmailCard].filter(Boolean).length;

  usePageSeo({
    title: 'About TSL Sustainability & Leadership',
    description:
      overview?.subtitle ||
      'Meet the Accra-based leadership team behind TSL Sustainability Ltd and TSL Academy (ISSB Training Partner), read our Founder’s Message, and explore our institutional partners, clients, and sponsors.',
    path: '/about',
    image: overview?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group.webp`,
    jsonLd: [
      buildOrganizationJsonLd(settings),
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
            name: 'About',
            item: 'https://tslsustainability.com/about',
          },
        ],
      },
    ],
  });

  return (
    <>
      <PageHero
        eyebrow={heroSource?.eyebrow || 'Who We Are'}
        title={heroSource?.title || 'About TSL Sustainability'}
        lede={
          heroSource?.subtitle ||
          'An indigenous African ESG consulting and executive training institution advancing credible sustainability governance, IFRS S1 & S2 readiness, and climate action across Ghana and Africa.'
        }
        mediaUrl={heroSource?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group.webp`}
        mediaAlt={heroSource?.media_alt || 'TSL Sustainability delegates and leadership in Accra'}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'About' }]}
        actions={
          heroPrimaryCta || heroSecondaryCta || companyProfilePdfUrl ? (
            <>
              {heroPrimaryCta ? (
                <ButtonLink
                  to={heroPrimaryCta.url}
                  external={heroPrimaryCta.external}
                  variant="inverse"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {heroPrimaryCta.label}
                </ButtonLink>
              ) : null}
              {companyProfilePdfUrl ? (
                <ButtonLink
                  to={companyProfilePdfUrl}
                  external
                  variant="ghost"
                  className="border border-amber-300/50 bg-amber-400/15 text-white hover:bg-amber-400/25 hover:text-white"
                  iconLeft={<FileDown className="h-4 w-4 text-amber-200" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Download Official Company Profile (PDF)
                </ButtonLink>
              ) : null}
              {heroSecondaryCta ? (
                <ButtonLink
                  to={heroSecondaryCta.url}
                  external={heroSecondaryCta.external}
                  variant="ghost"
                  className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  {heroSecondaryCta.label}
                </ButtonLink>
              ) : null}
            </>
          ) : undefined
        }
      />

      {/* 1. Institutional Story & Positioning */}
      <Section tone="plain" padding="md" border="bottom" container="default">
        <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="min-w-0 lg:col-span-6">
            <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
              Institutional Positioning
            </p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              {settings.tagline || 'Tomorrow’s Prosperity, Today’s Responsibility'}
            </h2>

            <Prose className="mt-5">
              <p>
                {overview?.body ||
                  'TSL Sustainability Ltd. is a distinguished indigenous ESG consulting and executive training institution headquartered in Accra, Ghana, serving organizations across Africa. We go beyond consultancy—creating innovative learning platforms through TSL Academy (ISSB Training Partner), convening strategic forums, and forging partnerships that accelerate lasting sustainable transformation.'}
              </p>
              <p>
                {reasonsSection?.body ||
                  'We embed sustainability at every level, recognizing it as a lever for economic growth, talent development, and meaningful social impact—guiding boards, finance leaders, and regulators from materiality diagnostics and Scope 1 & 2 emissions baselines through ISSA 5000 limited assurance readiness.'}
              </p>
            </Prose>

            {overviewFacts.length > 0 ? (
              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                {overviewFacts.map((fact, idx) => (
                  <Stat
                    key={`${fact.label}-${idx}`}
                    label={fact.label || 'Institution'}
                    value={fact.value || ''}
                  />
                ))}
              </div>
            ) : null}

            {companyProfilePdfUrl ? (
              <div className="mt-6">
                <ButtonLink
                  to={companyProfilePdfUrl}
                  external
                  variant="secondary"
                  size="md"
                  iconLeft={<FileDown className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Download Official Company Profile (PDF)
                </ButtonLink>
              </div>
            ) : null}
          </div>

          <div className="min-w-0 lg:col-span-6">
            <MediaFrame
              src={overview?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group.webp`}
              alt={
                overview?.media_alt ||
                'TSL Sustainability delegates and leadership group photograph in Accra'
              }
              ratio="3/2"
              width={900}
              height={600}
              caption="TSL Sustainability speakers, faculty, and corporate delegates photographed during our executive convening in Accra, Ghana."
            />
          </div>
        </div>
      </Section>

      {/* 2. Founder's Message (CMS-managed: about/founder_message) */}
      {showFounderSection ? (
        <Section
          id="founders-message"
          tone="tint"
          padding="md"
          border="bottom"
          container="default"
          className="scroll-mt-24"
        >
          <div className="overflow-hidden rounded-3xl border border-[#0C6460]/20 bg-white p-6 shadow-[var(--shadow-sm)] sm:p-10 lg:p-12">
            <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="min-w-0 lg:col-span-4">
                <TeamMemberPortrait
                  photoUrl={
                    founderSection?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/team/dr-lotsu.webp`
                  }
                  name={founderSignatoryName}
                  role={founderSignatoryRole}
                  className="rounded-2xl shadow-[var(--shadow-sm)]"
                />
                <div className="mt-4 rounded-xl border border-slate-200 bg-[var(--surface-page)] px-4 py-3.5">
                  <p className="font-display text-base font-bold text-[#024526]">
                    {founderSignatoryName}
                  </p>
                  <p className="mt-0.5 text-xs font-semibold text-[#0C6460]">
                    {founderSignatoryRole}
                  </p>
                </div>
              </div>

              <div className="min-w-0 lg:col-span-8">
                <div className="flex items-center gap-2.5">
                  <IconBadge
                    icon={<Quote className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    tone="teal"
                    size="sm"
                  />
                  <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase break-words [overflow-wrap:anywhere]">
                    {founderSection?.eyebrow || 'Founder’s Message'}
                  </p>
                </div>

                <h2 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-3xl">
                  {founderSection?.title || 'A Message from Our Founder & CEO'}
                </h2>

                {founderSection?.subtitle ? (
                  <p className="mt-4 border-l-4 border-[#0C6460] pl-4 text-base font-semibold leading-relaxed text-[#024526] break-words [overflow-wrap:anywhere] sm:text-lg">
                    {founderSection.subtitle}
                  </p>
                ) : null}

                <Prose className="mt-5">
                  {founderParagraphs.map((paragraph, idx) => (
                    <p key={idx}>{paragraph}</p>
                  ))}
                </Prose>

                {founderMotto ? (
                  <blockquote className="mt-6 rounded-xl border border-[#0C6460]/20 bg-[#EFFDFC]/75 px-5 py-4 text-sm font-medium italic leading-relaxed text-[#024526]">
                    “{founderMotto}”
                  </blockquote>
                ) : null}

                <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-5">
                  <div>
                    <p className="font-display text-base font-bold text-slate-900">
                      {founderSignatoryName}
                    </p>
                    <p className="text-xs font-medium text-slate-600">{founderSignatoryRole}</p>
                  </div>
                  <Badge label="Tomorrow’s Prosperity, Today’s Responsibility" tone="emerald" size="md" />
                </div>
              </div>
            </div>
          </div>
        </Section>
      ) : null}

      {/* 3. Vision, Mission, Who We Are, Our Approach & 4 Commitment Pillars */}
      {showMissionApproach ? (
        <Section
          id="guiding-principles"
          tone="plain"
          padding="md"
          border="bottom"
          container="default"
          className="scroll-mt-24 bg-white"
        >
          <SectionHeader
            eyebrow={missionApproach?.eyebrow || 'Guiding Principles & Commitment'}
            title={missionApproach?.title || 'Our Vision, Mission & Institutional Approach'}
            lede={missionLede}
          />

          {/* Vision & Mission Executive Cards */}
          <div className="mt-10 grid gap-6 lg:grid-cols-2">
            <article className="flex min-w-0 flex-col rounded-2xl border border-emerald-950/15 bg-[#024526] p-6 text-white shadow-[var(--shadow-sm)] sm:p-8">
              <div className="flex items-center gap-3">
                <IconBadge
                  icon={<Eye className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                  tone="inverse"
                  size="md"
                />
                <h3 className="font-display text-xl font-bold tracking-tight text-white">
                  Our Vision
                </h3>
              </div>
              <p className="mt-4 text-base leading-relaxed text-emerald-50/95 break-words [overflow-wrap:anywhere]">
                {guiding.vision}
              </p>
            </article>

            <article className="flex min-w-0 flex-col rounded-2xl border border-[#0C6460]/25 bg-[#EFFDFC] p-6 text-slate-900 shadow-[var(--shadow-xs)] sm:p-8">
              <div className="flex items-center gap-3">
                <IconBadge
                  icon={<Target className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                  tone="teal"
                  size="md"
                />
                <h3 className="font-display text-xl font-bold tracking-tight text-[#024526]">
                  Our Mission
                </h3>
              </div>
              <p className="mt-4 text-base leading-relaxed text-slate-700 break-words [overflow-wrap:anywhere]">
                {guiding.mission}
              </p>
            </article>
          </div>

          {/* Who We Are, What We Do (optional) & Our Approach */}
          <div
            className={`mt-6 grid gap-6 ${
              narrativeCards.length >= 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'
            }`}
          >
            {narrativeCards.map((block, idx) => (
              <Card key={block.title} tone="plain" padding="md">
                <div className="flex items-center gap-2.5">
                  <IconBadge
                    icon={
                      idx === 0 ? (
                        <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Compass className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      )
                    }
                    tone="teal"
                    size="sm"
                  />
                  <h3 className="text-lg font-bold tracking-tight text-slate-900">{block.title}</h3>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 break-words [overflow-wrap:anywhere]">
                  {block.body}
                </p>
              </Card>
            ))}
          </div>

          {/* 4 Commitment Pillars */}
          <div className="mt-10 rounded-2xl border border-slate-200 bg-[var(--surface-page)] p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                  Our Commitment
                </p>
                <h3 className="mt-1 text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  Four Institutional Pillars Driving Lasting ESG Impact
                </h3>
              </div>
              <Badge label="IFRS S1 & S2 · GRI · EU Taxonomy · SDGs" tone="teal" />
            </div>

            <ol
              role="list"
              className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4"
            >
              {guiding.commitments.map((pillar, idx) => (
                <li
                  key={`${pillar.title}-${idx}`}
                  className="flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#0C6460] tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </div>
                  <h4 className="mt-3 text-sm font-bold leading-snug text-slate-900 break-words [overflow-wrap:anywhere]">
                    {pillar.title}
                  </h4>
                  {pillar.description ? (
                    <p className="mt-2 text-xs leading-relaxed text-slate-600 break-words [overflow-wrap:anywhere]">
                      {pillar.description}
                    </p>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        </Section>
      ) : null}

      {/* 4. Official 8-Member Leadership & Specialist Team */}
      {showTeamSection ? (
        <Section id="team" tone="plain" padding="md" border="bottom" container="default" className="scroll-mt-24">
          <SectionHeader
            eyebrow={teamSection?.eyebrow || 'Meet Our Team'}
            title={teamSection?.title || 'Leadership & Core Specialists'}
            lede={
              teamSection?.subtitle ||
              'Executive leaders, compliance and finance directors, and ESG & sustainability specialists serving institutions across Ghana and Africa.'
            }
            action={
              <ButtonLink
                to="/careers"
                variant="secondary"
                size="sm"
                iconLeft={<Users className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
              >
                View Open Careers
              </ButtonLink>
            }
          />

          <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {team.map((member, idx) => (
              <Card
                key={`${member.name}-${idx}`}
                tone="plain"
                padding="md"
                hoverable
                media={
                  <TeamMemberPortrait
                    photoUrl={member.photo_url}
                    name={member.name}
                    role={member.role}
                    className="rounded-none border-0 border-b border-slate-100"
                  />
                }
                footer={
                  <div className="flex flex-col gap-2.5">
                    {contactVisibility.show_email && member.email ? (
                      <a
                        href={`mailto:${member.email}`}
                        className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-[#024526] underline-offset-4 transition-colors hover:text-[#0C6460] hover:underline"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span className="truncate">{member.email}</span>
                      </a>
                    ) : null}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setSelectedMember(member)}
                      className="w-full justify-center"
                    >
                      Read Full Profile
                    </Button>
                  </div>
                }
              >
                <h3 className="text-base font-bold text-slate-900">{member.name}</h3>
                <p className="mt-1 text-xs font-semibold text-[#0C6460]">{member.role}</p>
                {member.bio ? (
                  <p className="mt-3 line-clamp-3 flex-1 text-xs leading-relaxed text-slate-600">
                    {member.bio}
                  </p>
                ) : null}
              </Card>
            ))}
          </div>
        </Section>
      ) : null}

      {/* 5. Live Partners, Clients & Sponsors Directory (single authoritative source) */}
      <div id="partners" className="scroll-mt-24">
        <PartnersSponsorsSection mode="full" id="live-partners" />
      </div>

      {/* 5b. In the Media — 100% Admin-Backed Press & Broadcast Coverage */}
      {showPartnersSection && liveMediaPartners.length > 0 ? (
        <Section
          id="in-the-media"
          tone="tint"
          padding="md"
          border="bottom"
          container="default"
          className="scroll-mt-24"
        >
          <SectionHeader
            eyebrow="In the Media"
            title="Press & Broadcast Coverage"
            lede="National print, television, radio, and digital outlets that covered TSL Sustainability’s 2025 Africa Global ESG & Sustainability Reporting Summit in Accra."
            action={
              <ButtonLink
                to="/news"
                variant="secondary"
                size="sm"
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Explore Newsroom &amp; Insights
              </ButtonLink>
            }
          />

          <ul role="list" className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {liveMediaPartners.map((partner, idx) => {
              const showLogo = Boolean(
                partner.logo_url && failedMediaLogos[partner.id] !== partner.logo_url
              );
              const channelLabel = partner.media_channel?.trim() || 'Press & Broadcast Coverage';

              return (
                <li key={partner.id}>
                  <button
                    type="button"
                    onClick={() => setMediaSpotlightIndex(idx)}
                    className="group flex h-full w-full cursor-pointer items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-[var(--shadow-xs)] motion-safe:transition-[transform,border-color,box-shadow] motion-safe:duration-200 hover:-translate-y-0.5 hover:border-[#0C6460]/55 hover:shadow-[var(--shadow-md)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0C6460]"
                  >
                    <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/90 bg-white p-1.5 shadow-2xs">
                      {showLogo && partner.logo_url ? (
                        <img
                          src={partner.logo_url}
                          alt={`${partner.name} logo`}
                          width={120}
                          height={72}
                          loading="lazy"
                          decoding="async"
                          onError={() =>
                            setFailedMediaLogos((prev) => ({
                              ...prev,
                              [partner.id]: partner.logo_url ?? '',
                            }))
                          }
                          className="h-auto max-h-full w-auto max-w-full object-contain motion-safe:transition-transform motion-safe:duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="font-display text-xs font-extrabold tracking-wider text-[#024526]"
                        >
                          {getOrganizationInitials(partner.name)}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold tracking-[0.12em] text-[#0C6460] uppercase">
                        {channelLabel}
                      </p>
                      <h3 className="mt-1 font-display text-base font-bold tracking-tight text-slate-900 group-hover:text-[#024526]">
                        {partner.name}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                        {partner.description?.trim() || '2025 Africa Global ESG Summit · Accra'}
                      </p>
                    </div>

                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {/* 6. Relationship with TSL Academy */}
      {showAcademyLink ? (
        <Section tone="plain" padding="md" border="bottom" container="default" className="bg-white">
          <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 lg:col-span-7">
              <div className="flex flex-wrap items-center gap-2">
                <Badge
                  label={academyLinkSection?.eyebrow || 'ISSB Training Partner'}
                  tone="teal"
                  size="md"
                />
                {!academyLinkSection?.eyebrow ? (
                  <Badge label="Capacity Building Arm" tone="slate" size="md" />
                ) : null}
              </div>

              <h2 className="mt-4 text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-3xl">
                {academyLinkSection?.title || 'How TSL Sustainability Works Alongside TSL Academy'}
              </h2>

              <Prose className="mt-4">
                {academyLinkSection?.subtitle ? <p>{academyLinkSection.subtitle}</p> : null}
                <p>
                  {academyLinkSection?.body ||
                    academySection?.body ||
                    'TSL Academy operates as the dedicated executive education and capacity-building arm of TSL Sustainability. Accredited as an ISSB Training Partner, the Academy translates technical standards into practical workshops, seminars, webinars, technical memos, and applied research for African corporate teams.'}
                </p>
              </Prose>

              {academyPrimaryCta || academySecondaryCta ? (
                <div className="mt-7 flex flex-wrap items-center gap-3">
                  {academyPrimaryCta ? (
                    <ButtonLink
                      to={academyPrimaryCta.url}
                      external={academyPrimaryCta.external}
                      variant="primary"
                      iconLeft={<GraduationCap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      {academyPrimaryCta.label}
                    </ButtonLink>
                  ) : null}
                  {academySecondaryCta ? (
                    <ButtonLink
                      to={academySecondaryCta.url}
                      external={academySecondaryCta.external}
                      variant="secondary"
                      iconLeft={<Award className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />}
                    >
                      {academySecondaryCta.label}
                    </ButtonLink>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="min-w-0 lg:col-span-5">
              <MediaFrame
                src={
                  academyLinkSection?.media_url ||
                  academySection?.media_url ||
                  `${TSL_STORAGE_PUBLIC_BASE}/academy/training-2.webp`
                }
                alt={
                  academyLinkSection?.media_alt ||
                  academySection?.media_alt ||
                  'Corporate participants collaborating during a TSL Academy technical workshop in Accra'
                }
                ratio="4/3"
                width={720}
                height={540}
                caption="Participants drafting IFRS S1 and S2 disclosure matrices during a TSL Academy executive session in Accra."
              />
            </div>
          </div>
        </Section>
      ) : null}

      {/* 7. Contact & Office CTA */}
      <Section tone="plain" padding="md" container="default">
        {showCtaSection ? (
          <CtaBand
            eyebrow={ctaSection?.eyebrow || 'Accra Office & Advisory Desk'}
            title={ctaSection?.title || 'Engage Our Advisory or Academy Coordination Desk'}
            lede={
              ctaSection?.subtitle ||
              ctaSection?.body ||
              'Contact our office in Teshie Nungua Estates, Accra to discuss corporate ESG advisory proposals, board briefings, or institutional workshop nominations.'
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
        ) : null}

        {officeCardCount > 0 ? (
          <ul
            role="list"
            className={`mt-6 grid gap-4 ${
              officeCardCount === 1
                ? 'sm:grid-cols-1 max-w-xl'
                : officeCardCount === 2
                  ? 'sm:grid-cols-2'
                  : 'sm:grid-cols-3'
            }`}
          >
            {hasOfficeLocationCard ? (
              <li className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                    Office Address
                  </p>
                  {visibleAddress ? (
                    <p className="mt-1 text-sm text-slate-800 break-words">{visibleAddress}</p>
                  ) : null}
                  {visibleGhanaPostGps ? (
                    <p className="mt-2 inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                      <span className="font-semibold text-slate-700">GhanaPostGPS:</span>
                      <code
                        translate="no"
                        className="rounded-md border border-[#0C6460]/25 bg-[#EFFDFC] px-2 py-0.5 font-mono text-xs font-bold text-[#024526] tabular-nums"
                      >
                        {visibleGhanaPostGps}
                      </code>
                    </p>
                  ) : null}
                </div>
              </li>
            ) : null}

            {hasPhoneCard ? (
              <li className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <Phone className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                    Telephone
                  </p>
                  <div className="mt-0.5 flex flex-col items-start text-sm tabular-nums">
                    {visiblePhones.map((phone) => (
                      <a
                        key={phone}
                        href={normalizePhoneHref(phone)}
                        className="inline-flex min-h-11 items-center font-semibold text-slate-900 underline-offset-4 hover:text-[#0C6460] hover:underline"
                      >
                        {phone}
                      </a>
                    ))}
                  </div>
                </div>
              </li>
            ) : null}

            {hasEmailCard ? (
              <li className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
                <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                    Email Correspondence
                  </p>
                  <div className="mt-0.5 flex flex-col items-start text-sm">
                    {visibleEmail ? (
                      <a
                        href={`mailto:${visibleEmail}`}
                        className="inline-flex min-h-11 items-center font-semibold break-all text-slate-900 underline-offset-4 hover:text-[#0C6460] hover:underline"
                      >
                        {visibleEmail}
                      </a>
                    ) : null}
                    {visibleAcademyEmail ? (
                      <a
                        href={`mailto:${visibleAcademyEmail}`}
                        className="inline-flex min-h-11 items-center text-xs font-medium break-all text-slate-600 underline-offset-4 hover:text-[#0C6460] hover:underline"
                      >
                        {visibleAcademyEmail} (Nominations)
                      </a>
                    ) : null}
                  </div>
                </div>
              </li>
            ) : null}
          </ul>
        ) : null}
      </Section>

      {/* Native <dialog> Leadership Profile Modal */}
      <LeadershipProfileDialog
        member={selectedMember}
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
      />

      {/* Native <dialog> Media Partner Logo Zoom Modal */}
      <PartnerSpotlightDialog
        items={liveMediaPartners}
        activeIndex={mediaSpotlightIndex}
        onSelectIndex={setMediaSpotlightIndex}
        onClose={() => setMediaSpotlightIndex(null)}
      />
    </>
  );
}
