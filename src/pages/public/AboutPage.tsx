import { useState } from 'react';
import {
  ArrowRight,
  Award,
  Building2,
  GraduationCap,
  Mail,
  MapPin,
  Phone,
  Users,
} from 'lucide-react';
import {
  LeadershipProfileDialog,
  type LeadershipMember,
} from '../../components/sections/core/LeadershipProfileDialog';
import { PartnersSponsorsSection } from '../../components/sections/PartnersSponsorsSection';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CtaBand,
  MediaFrame,
  PageHero,
  Prose,
  Section,
  SectionHeader,
  Stat,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { resolveCmsCta } from '../../lib/cmsSafety';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { asRecordArray, normalizePhoneHref } from '../../lib/format';
import { buildOrganizationJsonLd, usePageSeo } from '../../lib/seo';

interface PartnerGroupItem extends Record<string, unknown> {
  group?: string;
  organizations?: string[];
}

const VERIFIED_TEAM: LeadershipMember[] = [
  {
    name: 'Dr. Ing. Shelter Lotsu',
    role: 'Founder, CEO & ESG and Sustainability Specialist',
    photo_url: `${TSL_STORAGE_PUBLIC_BASE}/team/dr-lotsu.webp`,
    bio: 'ESG and Sustainability specialist researching the impact of ESG reporting on business sustainability in developing economies. Corporate trainer and strategic advisor guiding boards and executives in integrating ESG into business models, disclosures, and investment strategy.',
  },
  {
    name: 'Ms. Abiba Nibalanaa Umar',
    role: 'Executive Assistant',
    photo_url: `${TSL_STORAGE_PUBLIC_BASE}/team/abiba.webp`,
    email: 'u.abiba@tslsustainability.com',
    bio: 'Leads executive office coordination, client and academy workshop enquiries, participant nominations, and sustainable business advocacy across TSL Sustainability programmes.',
  },
  {
    name: 'Ms. Hilda Sowah',
    role: 'Event Manager & Executive Assistant',
    photo_url: `${TSL_STORAGE_PUBLIC_BASE}/team/hilda.webp`,
    bio: 'Oversees corporate summit and executive workshop execution, venue and delegate logistics, partner coordination, and on-site conference operations.',
  },
  {
    name: 'Mr. MacDonald Bubuama',
    role: 'Media & Communications Consultant',
    photo_url: `${TSL_STORAGE_PUBLIC_BASE}/team/bubuama.webp`,
    bio: 'Brings over 30 years of experience in journalism, development communications, and brand marketing, directing strategic communications, editorial output, and media engagement.',
  },
];

const VERIFIED_PARTNER_GROUPS: PartnerGroupItem[] = [
  {
    group: 'Institutional & Convening Partners',
    organizations: [
      'Ministry of Lands and Natural Resources',
      'Ministry of Environment, Science, Technology and Innovation (MESTI)',
      'UN Global Compact Network Ghana',
      'Association of Ghana Industries (AGI)',
      'Mövenpick Ambassador Hotel Accra',
      'Perception Management International',
    ],
  },
  {
    group: 'Summit Sponsors & Technical Contributors',
    organizations: [
      'PwC Ghana',
      'Rango Construction',
      'Inogen Alliance',
      'HPC AG (Germany)',
      'Tahat Global',
      'SLB Consulting',
      'Gibbs West Africa',
    ],
  },
  {
    group: 'Participating Corporate & Public Institutions',
    organizations: [
      'VALCO',
      'Ghana Exim Bank',
      'Jospong Group',
      'Zoomlion',
      'Interplast',
      'GRIDCo',
      'KPMG',
      'Ghana Standards Authority',
      'UBA Ghana',
      'Securities and Exchange Commission (SEC)',
      'Environmental Protection Agency (EPA)',
      'ICAG',
    ],
  },
  {
    group: 'Media Coverage Partners',
    organizations: [
      'Daily Graphic',
      'GBC News',
      'Metro TV',
      'Citi FM',
      'GhanaWeb',
      'Joy News',
    ],
  },
];

const FALLBACK_OVERVIEW_FACTS = [
  {
    label: 'Headquarters',
    value: 'HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana',
  },
  {
    label: 'Academy Accreditation',
    value: 'ISSB Training Partner',
  },
  {
    label: 'Core Focus',
    value: 'ESG Advisory, IFRS S1 & S2 Disclosures, Scope 1 & 2 GHG, ISSA 5000 Assurance Readiness',
  },
  {
    label: 'Contact Desk',
    value: 'info@tslsustainability.com | +233 (0) 535 065 476',
  },
];

export function AboutPage() {
  const { settings, getSection, isSectionVisible } = useCms();
  const [selectedMember, setSelectedMember] = useState<LeadershipMember | null>(null);

  const heroSection = getSection('about', 'hero');
  const overview = getSection('about', 'overview');
  const missionApproach = getSection('about', 'mission_approach');
  const teamSection = getSection('about', 'team');
  const partnersHeader = getSection('about', 'partners_header');
  const partnersSection = getSection('about', 'partners_and_ecosystem');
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

  const showMissionApproach = isSectionVisible('about', 'mission_approach');
  const showTeamSection = isSectionVisible('about', 'team');
  const showPartnersSection = isSectionVisible('about', 'partners_and_ecosystem');
  const showAcademyLink = isSectionVisible('about', 'academy_link');
  const showCtaSection = isSectionVisible('about', 'cta');

  const cmsOverviewFacts = asRecordArray<{ label?: string; value?: string }>(overview?.items);
  const overviewFacts = cmsOverviewFacts.length > 0 ? cmsOverviewFacts : FALLBACK_OVERVIEW_FACTS;

  const cmsTeam = asRecordArray<LeadershipMember & Record<string, unknown>>(teamSection?.items);
  const team: LeadershipMember[] = cmsTeam.length > 0 ? cmsTeam : VERIFIED_TEAM;

  const cmsPartnerGroups = asRecordArray<PartnerGroupItem>(partnersSection?.items);
  const partnerGroups = cmsPartnerGroups.length > 0 ? cmsPartnerGroups : VERIFIED_PARTNER_GROUPS;

  const approachItems = asRecordArray<{ title?: string; description?: string }>(
    reasonsSection?.items
  );

  usePageSeo({
    title: 'About TSL Sustainability & Leadership',
    description:
      overview?.subtitle ||
      'Meet the Accra-based leadership team behind TSL Sustainability Ltd and TSL Academy (ISSB Training Partner), our institutional partners, and convening track record.',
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
          'Advancing credible ESG governance, IFRS S1 and S2 reporting readiness, and executive sustainability education across Ghana and West Africa.'
        }
        mediaUrl={heroSource?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group.webp`}
        mediaAlt={heroSource?.media_alt || 'TSL Sustainability delegates and leadership in Accra'}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'About' }]}
        actions={
          heroPrimaryCta || heroSecondaryCta ? (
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
                    'TSL Sustainability Ltd is an Accra-based sustainability advisory and executive training institution committed to "Tomorrow’s Prosperity, Today’s Responsibility." Through our corporate advisory practice and TSL Academy — an ISSB Training Partner — we assist boards, finance executives, auditors, and public institutions in integrating environmental, social, and governance discipline into business models, financial reporting, and capital allocation.'}
                </p>
                <p>
                  {reasonsSection?.body ||
                    'From initial board briefings and materiality diagnostics to Scope 1 and Scope 2 emissions baselines and ISSA 5000 pre-assurance reviews, our practice focuses on audit-ready governance grounded in Ghanaian regulatory expectations and international disclosure standards.'}
                </p>
              </Prose>

              <div className="mt-8 grid gap-4 sm:grid-cols-2">
                {overviewFacts.map((fact, idx) => (
                  <Stat
                    key={`${fact.label}-${idx}`}
                    label={fact.label || 'Institution'}
                    value={fact.value || ''}
                  />
                ))}
              </div>
            </div>

            <div className="min-w-0 space-y-6 lg:col-span-6">
              <MediaFrame
                src={
                  overview?.media_url ||
                  `${TSL_STORAGE_PUBLIC_BASE}/events/group.webp`
                }
                alt={
                  overview?.media_alt ||
                  'TSL Sustainability delegates and leadership group photograph in Accra'
                }
                ratio="3/2"
                width={900}
                height={600}
                caption="TSL Sustainability speakers, faculty, and corporate delegates photographed during our executive convening in Accra, Ghana."
              />

              {/* Mission and Approach in Prose */}
              {showMissionApproach ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-7">
                  <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase break-words [overflow-wrap:anywhere]">
                    {missionApproach?.eyebrow || 'Mission & Advisory Approach'}
                  </p>
                  <h3 className="mt-2 text-xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere]">
                    {missionApproach?.title || 'Standards-Grounded Practice for Developing Economies'}
                  </h3>
                  <Prose className="mt-3 text-sm sm:text-base">
                    <p>
                      {missionApproach?.subtitle ||
                        'Our work is shaped by applied research into how structured sustainability reporting strengthens enterprise resilience across Ghana and African capital markets. Every engagement links board oversight directly to accounting records, internal controls, and operational measurement rather than standalone narrative statements.'}
                    </p>
                    {missionApproach?.body ? (
                      <p>{missionApproach.body}</p>
                    ) : approachItems.length > 0 ? (
                      <p>
                        {approachItems
                          .map((item) => item.description)
                          .filter(Boolean)
                          .slice(0, 2)
                          .join(' ')}
                      </p>
                    ) : (
                      <p>
                        Advisory methodologies reflect the Institute of Chartered Accountants, Ghana
                        (ICAG) phased adoption schedule for IFRS&nbsp;S1 and IFRS&nbsp;S2, helping
                        Significant Public Interest Entities and Other Mandatory Adopters prepare
                        defensible disclosures ahead of mandatory limited assurance under
                        ISSA&nbsp;5000.
                      </p>
                    )}
                  </Prose>
                </div>
              ) : null}
            </div>
        </div>
      </Section>

      {/* 2. Leadership Team — Uniform aspect-[4/5] Portraits + Native Profile Dialog */}
      {showTeamSection ? (
      <Section tone="plain" padding="md" border="bottom" container="default" className="bg-white">
        <SectionHeader
          eyebrow={teamSection?.eyebrow || 'Our People'}
          title={teamSection?.title || 'Leadership & Core Team'}
          lede={
            teamSection?.subtitle ||
            'Experienced sustainability advisors, event operations leaders, and strategic communications professionals based in Accra.'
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
                <MediaFrame
                  src={member.photo_url || `${TSL_STORAGE_PUBLIC_BASE}/team/dr-lotsu.webp`}
                  alt={member.name || 'TSL Sustainability leadership member'}
                  kind="portrait"
                  ratio="4/5"
                  width={480}
                  height={600}
                  className="rounded-none border-0 border-b border-slate-100"
                />
              }
              footer={
                <div className="flex flex-col gap-2.5">
                  {member.email ? (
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

      {/* 3. Live Partners & Sponsors Directory (managed in Admin -> Partners & Sponsors) */}
      <PartnersSponsorsSection mode="full" id="live-partners" />

      {/* 3b. Institutional Partners, Sponsors & Media Partners (Summit Ecosystem Archive) */}
      {showPartnersSection ? (
      <Section
        id="partners"
        tone="tint"
        padding="md"
        border="bottom"
        container="default"
        className="scroll-mt-24"
      >
        <SectionHeader
          eyebrow={
            partnersHeader?.eyebrow || partnersSection?.eyebrow || 'Ecosystem & Convening Track Record'
          }
          title={
            partnersHeader?.title ||
            partnersSection?.title ||
            'Institutional Partners, Sponsors & Participating Organizations'
          }
          lede={
            partnersHeader?.subtitle ||
            partnersSection?.body ||
            partnersSection?.subtitle ||
            'Our summits, roundtables, and technical workshops bring together ministries, regulators, assurance firms, industry associations, and national media organizations across Ghana.'
          }
        />

        <div className="mt-10 grid gap-6 md:grid-cols-2">
          {partnerGroups.map((group, idx) => (
            <Card key={`${group.group}-${idx}`} tone="plain" padding="md">
              <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3.5">
                <Building2
                  className="h-4 w-4 shrink-0 text-[#0C6460]"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h3 className="text-base font-bold text-[#024526]">{group.group}</h3>
              </div>

              <ul role="list" className="mt-4 flex flex-wrap gap-2">
                {(group.organizations ?? []).map((org) => (
                  <li
                    key={org}
                    className="rounded-lg border border-slate-200 bg-[var(--surface-page)] px-3 py-1.5 text-xs font-medium text-slate-800"
                  >
                    {org}
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </Section>
      ) : null}

      {/* 4. Relationship with TSL Academy */}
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
                  'TSL Academy operates as the dedicated executive education and capacity-building arm of TSL Sustainability. Accredited as an ISSB Training Partner, the Academy translates technical standards into practical workshops, seminars, webinars, technical memos, and applied research for Ghanaian corporate teams.'}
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

      {/* 5. Contact & Office CTA */}
      <Section tone="plain" padding="md" container="default">
        {showCtaSection ? (
        <CtaBand
          eyebrow={ctaSection?.eyebrow || 'Accra Office & Advisory Desk'}
          title={ctaSection?.title || 'Engage Our Advisory or Academy Coordination Desk'}
          lede={
            ctaSection?.subtitle ||
            ctaSection?.body ||
            'Contact our office in Teshie-Nungua Estates, Accra to discuss corporate ESG advisory proposals, board briefings, or institutional workshop nominations.'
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

        <ul role="list" className="mt-6 grid gap-4 sm:grid-cols-3">
          <li className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                Office Address
              </p>
              <p className="mt-1 text-sm text-slate-800">
                {settings.address ||
                  'HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana'}
              </p>
            </div>
          </li>

          <li className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <Phone className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                Telephone
              </p>
              <div className="mt-0.5 flex flex-col items-start text-sm">
                {settings.support_phone ? (
                  <a
                    href={normalizePhoneHref(settings.support_phone)}
                    className="inline-flex min-h-11 items-center font-semibold text-slate-900 underline-offset-4 hover:text-[#0C6460] hover:underline"
                  >
                    {settings.support_phone}
                  </a>
                ) : null}
                {settings.secondary_phone ? (
                  <a
                    href={normalizePhoneHref(settings.secondary_phone)}
                    className="inline-flex min-h-11 items-center font-semibold text-slate-900 underline-offset-4 hover:text-[#0C6460] hover:underline"
                  >
                    {settings.secondary_phone}
                  </a>
                ) : null}
              </div>
            </div>
          </li>

          <li className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <Mail className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold tracking-wider text-slate-600 uppercase">
                Email Correspondence
              </p>
              <div className="mt-0.5 flex flex-col items-start text-sm">
                <a
                  href={`mailto:${settings.primary_email || 'info@tslsustainability.com'}`}
                  className="inline-flex min-h-11 items-center font-semibold break-all text-slate-900 underline-offset-4 hover:text-[#0C6460] hover:underline"
                >
                  {settings.primary_email || 'info@tslsustainability.com'}
                </a>
                <a
                  href="mailto:u.abiba@tslsustainability.com"
                  className="inline-flex min-h-11 items-center text-xs font-medium break-all text-slate-600 underline-offset-4 hover:text-[#0C6460] hover:underline"
                >
                  u.abiba@tslsustainability.com (Nominations)
                </a>
              </div>
            </div>
          </li>
        </ul>
      </Section>

      {/* Native <dialog> Leadership Profile Modal */}
      <LeadershipProfileDialog
        member={selectedMember}
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
      />
    </>
  );
}
