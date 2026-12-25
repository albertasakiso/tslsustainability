import { lazy, Suspense, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Globe2,
  GraduationCap,
  Landmark,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { HomeAcademySection } from '../../components/sections/core/HomeAcademySection';
import { HomeEventsSection } from '../../components/sections/core/HomeEventsSection';
import { HomeInsightsSection } from '../../components/sections/core/HomeInsightsSection';
import { HomeRegulatoryTeaser } from '../../components/sections/core/HomeRegulatoryTeaser';
import { HomeSummitSection } from '../../components/sections/core/HomeSummitSection';
import { PartnersSponsorsSection } from '../../components/sections/PartnersSponsorsSection';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardSkeleton,
  Container,
  CtaBand,
  EmptyState,
  IconBadge,
  MediaFrame,
  PublicFormGuard,
  Section,
  SectionHeader,
  ServiceIcon,
  submitPublicForm,
  usePublicFormGuard,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { isExternalCmsHref, resolveCmsCta, safeCmsHref } from '../../lib/cmsSafety';
import { asRecordArray, formatNumber } from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { buildOrganizationJsonLd, buildWebSiteJsonLd, usePageSeo } from '../../lib/seo';
import { trackFunnelEvent } from '../../lib/telemetry';

const AdCampaignEngine = lazy(() =>
  import('../../components/ads/AdCampaignEngine').then((m) => ({
    default: m.AdCampaignEngine,
  }))
);

const FALLBACK_HERO_EYEBROW = 'TSL Sustainability & TSL Academy — ISSB Training Partner';
const FALLBACK_HERO_TITLE = "Tomorrow's Prosperity, Today's Responsibility";
const FALLBACK_HERO_SUBTITLE =
  'At TSL Sustainability, we understand the complex challenges businesses face in embedding sustainability into their core operations. That is why we go beyond consultancy—we create innovative learning platforms, lead impactful projects, and forge partnerships that accelerate meaningful change.';
const FALLBACK_HERO_BODY =
  "Headquartered in Accra, Ghana and serving organizations across Africa, we pair ISSB Training Partner executive education with board-level ESG advisory, IFRS S1 & S2 disclosure readiness ahead of Ghana's ICAG adoption timeline, Scope 1 & 2 GHG accounting, and ISSA 5000 limited assurance preparation.";
const FALLBACK_HERO_PRIMARY_CTA = {
  label: 'Register for Q1 2027 IFRS Clinic',
  url: '/events/ifrs-scope-1-2-virtual-clinic-jan-2027',
};

const FALLBACK_HERO_FACTS = [
  { label: 'Accreditation', value: 'ISSB Training Partner' },
  { label: 'Mandatory SPIE Effective Date', value: '1 January 2027 (ICAG Roadmap)' },
  { label: 'Delivery Modes', value: 'In-Person, Virtual & Hybrid' },
  { label: 'Headquarters', value: 'Accra, Ghana' },
];

interface ImpactPlatformCardData {
  title: string;
  subtitle: string;
  description: string;
  highlights: string[];
  ctaLabel: string;
  ctaUrl: string;
}

const FALLBACK_IMPACT_PLATFORMS: ImpactPlatformCardData[] = [
  {
    title: 'ESG Summits, Conferences & Roundtables',
    subtitle: 'Flagship Continental Convenings',
    description:
      'High-level convenings connecting ministries, regulators, investors, and corporate leaders across Africa to accelerate practical ESG transition.',
    highlights: [
      'Africa Global ESG & Sustainability Reporting Summit',
      'Africa Climate Forum 2026 & Public-Private Climate Roundtables',
      'Executive Board & Policy Dialogue Forums',
    ],
    ctaLabel: 'Explore Summits & Events',
    ctaUrl: '/events',
  },
  {
    title: 'Webinars & Thematic Workshops',
    subtitle: 'TSL Academy Practical Learning Tracks',
    description:
      'Practitioner-led virtual clinics, masterclasses, and thematic capacity-building sessions equipping finance, audit, and operations teams.',
    highlights: [
      'Climate Finance & Transition Capital',
      'Sustainable Procurement & Supply Chains',
      'Green Innovation & Corporate Transparency',
    ],
    ctaLabel: 'Explore TSL Academy',
    ctaUrl: '/academy',
  },
  {
    title: 'Climate Action Projects & Impact Financing',
    subtitle: 'Mobilizing Bankable Climate Solutions',
    description:
      'Originating, structuring, and supporting bankable climate mitigation and adaptation initiatives across energy, infrastructure, and local communities.',
    highlights: [
      'Climate Action Fund Initiatives',
      'Project Preparation & Impact Financing',
      'Sustainable Infrastructure & Energy Projects',
      'Community Resilience & Adaptation Programs',
    ],
    ctaLabel: 'Explore Climate Financing',
    ctaUrl: '/services/climate-action-projects-impact-financing',
  },
];

const FALLBACK_WHY_CHOOSE_REASONS = [
  {
    title: 'Expertise',
    description:
      'Deep technical command across IFRS S1 & S2, GRI Standards, TCFD, SASB, EU Taxonomy, Scope 1 & 2 GHG accounting, and ISSB Training Partner executive education.',
  },
  {
    title: 'Tailored Solutions',
    description:
      'Sector-specific advisory and capacity building engineered for banking, electricity and power, agriculture, extractives, manufacturing, and public institutions.',
  },
  {
    title: 'Proven Results',
    description:
      'Track record delivering board ESG strategies, audit-ready sustainability disclosures, national ESG summits, and measurable corporate transition outcomes.',
  },
  {
    title: 'Local Insight, Global Standards',
    description:
      'Indigenous African context and Ghana ICAG regulatory alignment combined with international investor disclosure and ISSA 5000 assurance rigor.',
  },
  {
    title: 'Commitment to Impact',
    description:
      'Going beyond consultancy to build institutional capacity, mobilize climate and impact finance, and advance resilient, equitable prosperity across Africa.',
  },
];

function extractStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry === 'string') return entry.trim();
      if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        return String(rec.title ?? rec.label ?? rec.name ?? rec.text ?? '').trim();
      }
      return '';
    })
    .filter((s) => s.length > 0);
}

function normalizeImpactPlatforms(rawItems: unknown): ImpactPlatformCardData[] {
  const records = asRecordArray<Record<string, unknown>>(rawItems);
  if (records.length === 0) return FALLBACK_IMPACT_PLATFORMS;

  const parsed = records
    .map((rec, idx) => {
      const fallback = FALLBACK_IMPACT_PLATFORMS[idx] ?? FALLBACK_IMPACT_PLATFORMS[0];
      const title = String(rec.title ?? rec.name ?? rec.heading ?? '').trim();
      const subtitle = String(rec.subtitle ?? rec.eyebrow ?? '').trim();
      const description = String(rec.description ?? rec.summary ?? rec.body ?? '').trim();
      if (!title && !description) return null;

      const highlights = extractStringList(
        rec.highlights ?? rec.points ?? rec.initiatives ?? rec.sub_items ?? rec.bullets ?? rec.items
      );
      const rawUrl = rec.cta_url ?? rec.url ?? rec.href ?? rec.path ?? rec.link;
      const safeUrl = safeCmsHref(rawUrl, fallback.ctaUrl) ?? fallback.ctaUrl;
      const ctaLabel =
        String(rec.cta_label ?? rec.link_label ?? rec.action_label ?? '').trim() || fallback.ctaLabel;

      return {
        title: title || fallback.title,
        subtitle: subtitle || fallback.subtitle,
        description: description || fallback.description,
        highlights: highlights.length > 0 ? highlights : fallback.highlights,
        ctaLabel,
        ctaUrl: safeUrl,
      };
    })
    .filter((item): item is ImpactPlatformCardData => Boolean(item));

  return parsed.length > 0 ? parsed : FALLBACK_IMPACT_PLATFORMS;
}

export function HomePage() {
  const {
    settings,
    contactVisibility,
    getSection,
    isSectionVisible,
    services,
    events,
    programs,
    articles,
    media,
    loading,
    openEventRegistration,
  } = useCms();

  const hero = getSection('home', 'hero');
  const servicesHeader = getSection('home', 'services_header');
  const impactPlatformsSection = getSection('home', 'impact_platforms');
  const eventsHeader = getSection('home', 'events_header');
  const insightsHeader = getSection('home', 'insights_header');
  const finalCta = getSection('home', 'final_cta');
  const newsletterSection = getSection('home', 'newsletter');
  const spotlight = getSection('home', 'workshop_spotlight');
  const reasons = getSection('home', 'partner_reasons');
  const academySection = getSection('home', 'academy_overview');
  const summit = getSection('home', 'summit_showcase');
  const roadmapSection = getSection('esg', 'ghana_ifrs_roadmap');

  const showImpactPlatforms = isSectionVisible('home', 'impact_platforms');
  const showAcademySection = isSectionVisible('home', 'academy_overview');
  const showSummitSection = isSectionVisible('home', 'summit_showcase');
  const showRoadmapSection = isSectionVisible('esg', 'ghana_ifrs_roadmap');
  const showReasonsSection = isSectionVisible('home', 'partner_reasons') && Boolean(reasons);
  const showFinalCta = isSectionVisible('home', 'final_cta');
  const showNewsletter = isSectionVisible('home', 'newsletter');

  const nowMs = Date.now();
  const upcomingEvents = events
    .filter((e) => {
      const openStatus = e.status === 'registration_open' || e.status === 'published';
      const endTs = Date.parse(e.end_date || e.start_date);
      const notEnded = Number.isFinite(endTs) ? endTs >= nowMs : true;
      return openStatus && notEnded;
    })
    .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())
    .slice(0, 3);

  const nextHeroEvent = upcomingEvents[0];
  const rawHeroPrimaryCta = resolveCmsCta(hero, 'primary', FALLBACK_HERO_PRIMARY_CTA);
  const heroPrimaryCta = (() => {
    if (!rawHeroPrimaryCta) return null;
    const slugMatch = rawHeroPrimaryCta.url.match(/^\/events\/([a-z0-9-]+)/i);
    if (slugMatch && events.length > 0) {
      const targetSlug = slugMatch[1].toLowerCase();
      const linked = events.find((e) => e.slug.toLowerCase() === targetSlug);
      const isLapsed =
        linked &&
        (linked.status === 'completed' ||
          linked.status === 'cancelled' ||
          (Number.isFinite(Date.parse(linked.end_date || linked.start_date)) &&
            Date.parse(linked.end_date || linked.start_date) < nowMs));
      if (isLapsed) {
        return {
          label: nextHeroEvent ? 'Register for Upcoming Workshop' : 'Explore TSL Academy Events',
          url: nextHeroEvent ? `/events/${nextHeroEvent.slug}` : '/events',
          external: false,
        };
      }
    }
    return rawHeroPrimaryCta;
  })();
  const heroSecondaryCta = resolveCmsCta(hero, 'secondary', {
    label: 'Explore Advisory Services',
    url: '/services',
  });
  const servicesHeaderCta = resolveCmsCta(servicesHeader, 'primary', {
    label: `Explore All ${formatNumber(services.length || 13)} Practices`,
    url: '/services',
  });
  const reasonsCta = resolveCmsCta(reasons, 'primary', {
    label: 'About Our Leadership',
    url: '/about',
  });
  const finalCtaPrimary = resolveCmsCta(finalCta, 'primary', {
    label: 'Request Technical Proposal',
    url: '/contact?tab=rfp',
  });
  const finalCtaSecondary = resolveCmsCta(finalCta, 'secondary', {
    label: 'Contact Accra Office',
    url: '/contact',
  });

  const cmsHeroFacts = asRecordArray<{ label?: string; value?: string }>(hero?.items);
  const heroMetaItems = cmsHeroFacts.length > 0 ? cmsHeroFacts : FALLBACK_HERO_FACTS;
  const cmsReasonItems = asRecordArray<{ title?: string; description?: string }>(reasons?.items);
  const reasonItems = cmsReasonItems.length > 0 ? cmsReasonItems : FALLBACK_WHY_CHOOSE_REASONS;
  const impactPlatformCards = normalizeImpactPlatforms(impactPlatformsSection?.items);

  const featuredFlagged = services.filter((s) => s.is_featured);
  const featuredServices = (featuredFlagged.length > 0 ? featuredFlagged : services).slice(0, 6);
  const summitPhotos = media.filter((m) => m.is_featured).slice(0, 5);
  const galleryPreview = summitPhotos.length > 0 ? summitPhotos : media.slice(0, 5);

  // Technical Memos subscription state
  const emailId = useId();
  const emailErrorId = useId();
  const nameId = useId();
  const orgId = useId();
  const emailInputRef = useRef<HTMLInputElement>(null);
  const nlGuardInputRef = useRef<HTMLInputElement>(null);
  const [nlName, setNlName] = useState('');
  const [nlEmail, setNlEmail] = useState('');
  const [nlOrg, setNlOrg] = useState('');
  const [nlGuardOpen, setNlGuardOpen] = useState(false);
  const [nlGuardError, setNlGuardError] = useState<string | null>(null);
  const [nlSubmitting, setNlSubmitting] = useState(false);
  const [nlStatus, setNlStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [nlMessage, setNlMessage] = useState('');

  const nlGuard = usePublicFormGuard({ active: nlGuardOpen });

  usePageSeo({
    title: 'TSL Sustainability & TSL Academy | ESG Advisory & IFRS S1/S2 Training Ghana',
    description:
      hero?.subtitle ||
      'TSL Sustainability and TSL Academy (ISSB Training Partner) provide ESG strategy, IFRS S1 and S2 disclosure readiness, Scope 1 and 2 GHG accounting, limited assurance advisory, and executive training in Accra, Ghana.',
    path: '/',
    image: hero?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`,
    jsonLd: [buildOrganizationJsonLd(settings), buildWebSiteJsonLd(settings)],
  });

  async function handleNewsletterSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (nlSubmitting) return;
    setNlGuardError(null);
    const cleanEmail = nlEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cleanEmail)) {
      setNlStatus('error');
      setNlMessage('Enter a valid work email address, such as name@organization.com.');
      emailInputRef.current?.focus();
      return;
    }
    if (!nlGuardOpen) {
      setNlGuardOpen(true);
      setNlStatus('idle');
      setNlMessage('');
      window.setTimeout(() => nlGuardInputRef.current?.focus(), 120);
      return;
    }
    const captchaErr = nlGuard.validateBeforeSubmit();
    if (captchaErr) {
      setNlGuardError(captchaErr);
      nlGuardInputRef.current?.focus();
      return;
    }
    setNlSubmitting(true);
    setNlStatus('idle');
    setNlMessage('');
    try {
      const result = await submitPublicForm(
        'newsletter_subscribe',
        {
          email: cleanEmail,
          full_name: nlName.trim() || null,
          organization: nlOrg.trim() || null,
        },
        nlGuard.getGuardPayload()
      );
      if (!result.ok) {
        if (result.code === 'captcha_failed') {
          setNlGuardError(result.error || 'Verification failed. Solve the new challenge and try again.');
          void nlGuard.resetChallenge(true);
        } else {
          const fallbackEmail =
            contactVisibility.show_email && settings.primary_email?.trim()
              ? settings.primary_email.trim()
              : null;
          setNlStatus('error');
          setNlMessage(
            result.error ||
              (fallbackEmail
                ? `Subscription could not be recorded at this time. Please retry or email ${fallbackEmail}.`
                : 'Subscription could not be recorded at this time. Please retry shortly.')
          );
          if (result.code !== 'rate_limited') {
            void nlGuard.resetChallenge(true);
          }
        }
        return;
      }
      setNlStatus('success');
      trackFunnelEvent('form_submit', {
        ctaId: 'home_newsletter_subscribe',
        ctaLabel: 'Technical Memos Subscription',
      });
      setNlMessage(
        'Subscribed. You will receive TSL Sustainability technical memos, ICAG IFRS S1 and S2 briefings, and TSL Academy cohort notices.'
      );
      setNlName('');
      setNlEmail('');
      setNlOrg('');
      setNlGuardError(null);
      setNlGuardOpen(false);
      void nlGuard.resetChallenge(false);
    } finally {
      setNlSubmitting(false);
    }
  }

  const emailInvalid = nlStatus === 'error';

  return (
    <>
      {/* 1. Editorial Institutional Hero */}
      <section
        data-theme="dark"
        className="relative overflow-hidden border-b border-emerald-950/30 bg-[#024526] text-white"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(12,100,96,0.7),transparent_58%),radial-gradient(ellipse_at_bottom_left,rgba(180,83,9,0.16),transparent_52%)]"
        />

        <Container className="relative py-14 sm:py-20 lg:py-24">
          <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 lg:col-span-7">
              <p className="inline-flex max-w-full items-center gap-2 rounded-full border border-emerald-300/30 bg-[#0C6460]/70 px-3.5 py-1.5 text-xs font-semibold tracking-[0.12em] text-emerald-50 uppercase">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-amber-200"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                  {hero?.eyebrow || FALLBACK_HERO_EYEBROW}
                </span>
              </p>

              <h1
                id="main-content"
                tabIndex={-1}
                className="mt-5 text-3xl font-bold tracking-tight text-white break-words [overflow-wrap:anywhere] sm:text-5xl lg:text-[3.25rem]"
              >
                {hero?.title || FALLBACK_HERO_TITLE}
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-emerald-50/95 break-words [overflow-wrap:anywhere] sm:text-lg">
                {hero?.subtitle || FALLBACK_HERO_SUBTITLE}
              </p>

              {(hero ? hero.body : FALLBACK_HERO_BODY) ? (
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-emerald-100/85 break-words [overflow-wrap:anywhere]">
                  {hero ? hero.body : FALLBACK_HERO_BODY}
                </p>
              ) : null}

              {heroPrimaryCta || heroSecondaryCta ? (
                <div className="mt-8 flex flex-wrap items-center gap-3">
                  {heroPrimaryCta ? (
                    <ButtonLink
                      to={heroPrimaryCta.url}
                      external={heroPrimaryCta.external}
                      data-cta="home_hero_primary"
                      variant="inverse"
                      size="lg"
                      iconRight={
                        <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      }
                    >
                      {heroPrimaryCta.label}
                    </ButtonLink>
                  ) : null}

                  {heroSecondaryCta ? (
                    <ButtonLink
                      to={heroSecondaryCta.url}
                      external={heroSecondaryCta.external}
                      data-cta="home_hero_secondary"
                      variant="ghost"
                      size="lg"
                      className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                    >
                      {heroSecondaryCta.label}
                    </ButtonLink>
                  ) : null}
                </div>
              ) : null}

              <dl className="mt-10 grid grid-cols-2 gap-x-5 gap-y-4 border-t border-white/15 pt-7 sm:grid-cols-4">
                {heroMetaItems.map((item, idx) => (
                  <div key={`${item.label}-${idx}`} className="min-w-0">
                    <dt className="text-[11px] font-semibold tracking-[0.12em] text-emerald-200 uppercase">
                      {item.label}
                    </dt>
                    <dd className="mt-1 text-sm font-semibold text-white tabular-nums">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="min-w-0 space-y-5 lg:col-span-5 lg:pt-2">
              <figure className="overflow-hidden rounded-2xl border border-white/15 bg-[#022c22] shadow-[var(--shadow-lg)]">
                <img
                  src={
                    hero?.media_url ||
                    `${TSL_STORAGE_PUBLIC_BASE}/events/group2.webp`
                  }
                  alt={
                    hero?.media_alt ||
                    'Delegates and faculty gathered at a TSL Sustainability executive programme in Accra, Ghana'
                  }
                  width={900}
                  height={600}
                  loading="eager"
                  fetchPriority="high"
                  decoding="sync"
                  className="aspect-[3/2] w-full object-cover"
                />
                <figcaption className="flex flex-wrap items-center justify-between gap-3 px-5 py-1.5 text-xs text-emerald-100">
                  <span className="font-semibold text-white" translate="no">
                    TSL Sustainability · Accra, Ghana
                  </span>
                  <Link
                    to="/verify"
                    data-cta="home_hero_verify_certificate"
                    className="inline-flex min-h-11 items-center px-1 font-semibold text-amber-200 underline-offset-4 transition-colors hover:text-white hover:underline"
                  >
                    Verify Certificate
                  </Link>
                </figcaption>
              </figure>

              <Suspense fallback={null}>
                <AdCampaignEngine placement="hero_spotlight" />
              </Suspense>
            </div>
          </div>
        </Container>
      </section>

      {/* 2. Advisory Services Overview */}
      <Section tone="plain" padding="md" container="default">
        <SectionHeader
          eyebrow={servicesHeader?.eyebrow || 'Advisory Practice Areas'}
          title={servicesHeader?.title || 'Technical ESG & Sustainability Services'}
          lede={
            servicesHeader?.subtitle ||
            'Structured advisory mandates assisting corporate boards, finance teams, and sustainability officers from materiality review through ISSA 5000 limited assurance readiness.'
          }
          action={
            servicesHeaderCta ? (
              <ButtonLink
                to={servicesHeaderCta.url}
                external={servicesHeaderCta.external}
                variant="link"
                className="min-h-11 py-2"
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                {servicesHeaderCta.label}
              </ButtonLink>
            ) : undefined
          }
        />

        <div className="mt-10">
          {loading && featuredServices.length === 0 ? (
            <CardSkeleton count={6} />
          ) : featuredServices.length === 0 ? (
            <EmptyState
              title="Advisory Practice Directory"
              description="Our full range of ESG reporting, climate accounting, and assurance readiness practices is available on the Services page."
              actionLabel="Browse Services"
              actionTo="/services"
            />
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {featuredServices.map((service) => (
                <Card
                  key={service.id}
                  hoverable
                  padding="md"
                  header={
                    <div className="flex items-start justify-between gap-3">
                      <IconBadge
                        icon={
                          <ServiceIcon
                            name={service.icon_name || service.title}
                            className="h-5 w-5"
                          />
                        }
                        tone="teal"
                        size="md"
                      />
                      {service.category ? <Badge label={service.category} tone="slate" /> : null}
                    </div>
                  }
                  footer={
                    <Link
                      to={`/services/${service.slug}`}
                      className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0C6460] transition-colors hover:text-[#024526]"
                    >
                      View Scope &amp; Deliverables
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  }
                >
                  <h3 className="text-lg font-bold tracking-tight text-slate-900">
                    <Link
                      to={`/services/${service.slug}`}
                      className="transition-colors hover:text-[#0C6460]"
                    >
                      {service.title}
                    </Link>
                  </h3>

                  {service.summary ? (
                    <p className="mt-2.5 flex-1 text-sm leading-relaxed text-slate-600">
                      {service.summary}
                    </p>
                  ) : null}

                  {service.standard_framework ? (
                    <p className="mt-4 text-xs font-medium text-slate-500">
                      {service.standard_framework}
                    </p>
                  ) : null}
                </Card>
              ))}
            </div>
          )}
        </div>

        <Suspense fallback={null}>
          <AdCampaignEngine placement="inline_banner" />
        </Suspense>
      </Section>

      {/* 3b. Our Impact Platforms (CMS-managed: home/impact_platforms) */}
      {showImpactPlatforms ? (
        <Section tone="tint" padding="md" border="both" container="default">
          <SectionHeader
            eyebrow={impactPlatformsSection?.eyebrow || 'Beyond Consultancy'}
            title={impactPlatformsSection?.title || 'Our Impact Platforms'}
            lede={
              impactPlatformsSection?.subtitle ||
              impactPlatformsSection?.body ||
              'We create innovative learning platforms, convene strategic African ESG forums, and originate bankable climate action projects that accelerate lasting sustainable transformation.'
            }
          />

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {impactPlatformCards.map((platform, idx) => {
              const Icon = idx === 0 ? Globe2 : idx === 1 ? GraduationCap : Landmark;
              const external = isExternalCmsHref(platform.ctaUrl);

              return (
                <Card
                  key={`${platform.title}-${idx}`}
                  tone="plain"
                  padding="md"
                  hoverable
                  header={
                    <div className="flex items-center justify-between gap-3">
                      <IconBadge
                        icon={<Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                        tone={idx === 2 ? 'forest' : 'teal'}
                        size="md"
                      />
                      <span className="font-mono text-xs font-semibold text-[#0C6460] tabular-nums">
                        Platform {String(idx + 1).padStart(2, '0')}
                      </span>
                    </div>
                  }
                  footer={
                    external ? (
                      <a
                        href={platform.ctaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0C6460] transition-colors hover:text-[#024526]"
                      >
                        {platform.ctaLabel}
                        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </a>
                    ) : (
                      <Link
                        to={platform.ctaUrl}
                        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#0C6460] transition-colors hover:text-[#024526]"
                      >
                        {platform.ctaLabel}
                        <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </Link>
                    )
                  }
                >
                  <h3 className="text-lg font-bold tracking-tight text-slate-900">
                    {platform.title}
                  </h3>
                  {platform.subtitle ? (
                    <p className="mt-1 text-xs font-semibold text-[#0C6460]">{platform.subtitle}</p>
                  ) : null}
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600">
                    {platform.description}
                  </p>
                  {platform.highlights.length > 0 ? (
                    <ul role="list" className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                      {platform.highlights.map((item) => (
                        <li
                          key={item}
                          className="flex items-start gap-2 text-xs leading-relaxed font-medium text-slate-700"
                        >
                          <CheckCircle2
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0C6460]"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 break-words">{item}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Card>
              );
            })}
          </div>
        </Section>
      ) : null}

      {/* 4. TSL Academy Feature Block with Delivery Modes */}
      {showAcademySection ? (
        <HomeAcademySection academySection={academySection} programs={programs} loading={loading} />
      ) : null}

      {/* 5. Upcoming Events & Flagship Workshop Spotlight (auto-hides when 0 future events) */}
      <HomeEventsSection
        spotlight={spotlight}
        eventsHeader={eventsHeader}
        upcomingEvents={upcomingEvents}
        allEvents={events}
        loading={loading}
        onRegister={openEventRegistration}
      />

      {/* 6. 2025 Africa Global ESG Summit Story & Gallery Mosaic */}
      {showSummitSection ? <HomeSummitSection summit={summit} photos={galleryPreview} /> : null}

      {/* 7. Regulatory Timeline Teaser (ICAG 2027 / 2028) */}
      {showRoadmapSection ? <HomeRegulatoryTeaser roadmap={roadmapSection} /> : null}

      {/* 8. Why Choose TSL Sustainability — Balanced 5-Pillar Grid (CMS-managed) */}
      {showReasonsSection && reasons ? (
        <Section tone="plain" padding="md" border="bottom" container="default" className="bg-white">
          <div className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
            <div className={`min-w-0 ${reasons.media_url ? 'lg:col-span-7' : 'lg:col-span-9'}`}>
              <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase break-words [overflow-wrap:anywhere]">
                {reasons.eyebrow || 'Why Choose TSL Sustainability'}
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-3xl">
                {reasons.title}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-700 break-words [overflow-wrap:anywhere] sm:text-base">
                {reasons.body || reasons.subtitle}
              </p>
              {reasonsCta ? (
                <div className="mt-6 flex flex-wrap gap-3">
                  <ButtonLink
                    to={reasonsCta.url}
                    external={reasonsCta.external}
                    variant="secondary"
                    size="sm"
                    iconRight={
                      <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    }
                  >
                    {reasonsCta.label}
                  </ButtonLink>
                </div>
              ) : null}
            </div>

            {reasons.media_url ? (
              <div className="min-w-0 lg:col-span-5">
                <MediaFrame
                  src={reasons.media_url}
                  alt={reasons.media_alt || 'TSL Sustainability executive facilitation session'}
                  ratio="3/2"
                  width={640}
                  height={426}
                />
              </div>
            ) : null}
          </div>

          <ol
            role="list"
            className={`mt-10 grid gap-5 sm:grid-cols-2 ${
              reasonItems.length === 5
                ? 'lg:grid-cols-6'
                : reasonItems.length === 4
                  ? 'lg:grid-cols-4'
                  : 'lg:grid-cols-3'
            }`}
          >
            {reasonItems.map((item, idx) => {
              const spanClass =
                reasonItems.length === 5
                  ? idx < 3
                    ? 'lg:col-span-2'
                    : idx === 4
                      ? 'sm:col-span-2 lg:col-span-3'
                      : 'lg:col-span-3'
                  : reasonItems.length % 2 === 1 && idx === reasonItems.length - 1
                    ? 'sm:col-span-2 lg:col-span-1'
                    : '';

              return (
                <li
                  key={`${item.title}-${idx}`}
                  className={`flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-[var(--surface-page)] p-6 break-words [overflow-wrap:anywhere] ${spanClass}`}
                >
                  <span className="font-mono text-xs font-semibold text-[#0C6460] tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <h3 className="mt-3 text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
                </li>
              );
            })}
          </ol>
        </Section>
      ) : null}

      {/* 9. Latest Technical Memos & Insights */}
      <HomeInsightsSection
        insightsHeader={insightsHeader}
        articles={articles}
        loading={loading}
      />

      {/* 10. Consultation CTA Band & Technical Memos Briefing Subscription */}
      {showFinalCta || showNewsletter ? (
        <Section tone="plain" padding="md" container="default">
          {showFinalCta ? (
            <CtaBand
              eyebrow={finalCta?.eyebrow || 'Advisory & Corporate Training'}
              title={
                finalCta?.title ||
                'Prepare Your Organization for Mandatory IFRS S1 & S2 Reporting'
              }
              lede={
                finalCta?.subtitle ||
                finalCta?.body ||
                'Speak with our Accra advisory desk regarding gap assessments, Scope 1 and 2 emissions accounting, ISSA 5000 pre-assurance preparation, or in-house TSL Academy cohorts.'
              }
              tone="forest"
              primaryAction={
                finalCtaPrimary ? (
                  <ButtonLink
                    to={finalCtaPrimary.url}
                    external={finalCtaPrimary.external}
                    data-cta="home_final_cta_primary"
                    variant="inverse"
                    size="lg"
                    iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                  >
                    {finalCtaPrimary.label}
                  </ButtonLink>
                ) : undefined
              }
              secondaryAction={
                finalCtaSecondary ? (
                  <ButtonLink
                    to={finalCtaSecondary.url}
                    external={finalCtaSecondary.external}
                    data-cta="home_final_cta_secondary"
                    variant="ghost"
                    size="lg"
                    className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    {finalCtaSecondary.label}
                  </ButtonLink>
                ) : undefined
              }
            />
          ) : null}

          {showNewsletter ? (
            <div
              className={`${showFinalCta ? 'mt-8 ' : ''}rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-8`}
            >
              <div className="grid items-center gap-8 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-5">
                  <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                    <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="break-words [overflow-wrap:anywhere]">
                      {newsletterSection?.eyebrow || 'Technical Memos & Cohort Notices'}
                    </span>
                  </p>
                  <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 break-words [overflow-wrap:anywhere] sm:text-2xl">
                    {newsletterSection?.title || 'Receive Ghana IFRS S1 & S2 Regulatory Briefings'}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 break-words [overflow-wrap:anywhere]">
                    {newsletterSection?.subtitle ||
                      'Receive ICAG implementation updates, TSL Academy technical memos on Scope 1 and 2 disclosures, and upcoming workshop enrolment dates.'}
                  </p>
                </div>

            <form
              onSubmit={handleNewsletterSubmit}
              noValidate
              className="space-y-3 lg:col-span-7"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={nameId} className="block text-xs font-semibold text-slate-700">
                    Full Name
                  </label>
                  <input
                    id={nameId}
                    name="full_name"
                    type="text"
                    autoComplete="name"
                    value={nlName}
                    onChange={(e) => setNlName(e.target.value)}
                    placeholder="Ama Mensah…"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label htmlFor={orgId} className="block text-xs font-semibold text-slate-700">
                    Organization
                  </label>
                  <input
                    id={orgId}
                    name="organization"
                    type="text"
                    autoComplete="organization"
                    value={nlOrg}
                    onChange={(e) => setNlOrg(e.target.value)}
                    placeholder="Organization name…"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="min-w-0 flex-1">
                  <label htmlFor={emailId} className="block text-xs font-semibold text-slate-700">
                    Work Email Address <span className="text-rose-700">*</span>
                  </label>
                  <input
                    ref={emailInputRef}
                    id={emailId}
                    name="email"
                    type="email"
                    inputMode="email"
                    required
                    autoComplete="email"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={emailInvalid}
                    aria-describedby={emailInvalid ? emailErrorId : undefined}
                    value={nlEmail}
                    onFocus={() => {
                      if (!nlGuardOpen) setNlGuardOpen(true);
                    }}
                    onChange={(e) => {
                      setNlEmail(e.target.value);
                      if (!nlGuardOpen && e.target.value.trim().length > 0) {
                        setNlGuardOpen(true);
                      }
                      if (nlStatus === 'error') {
                        setNlStatus('idle');
                        setNlMessage('');
                      }
                    }}
                    placeholder="name@organization.com…"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                  />
                </div>

                <Button
                  type="submit"
                  variant="amber"
                  size="md"
                  loading={nlSubmitting}
                  loadingText="Subscribing…"
                  className="shrink-0"
                >
                  {newsletterSection?.cta_primary_label?.trim() || 'Subscribe'}
                </Button>
              </div>

              {nlGuardOpen ? (
                <PublicFormGuard
                  guard={nlGuard}
                  compact
                  error={nlGuardError}
                  inputRef={nlGuardInputRef}
                />
              ) : null}

              <div aria-live="polite">
                {nlStatus === 'success' ? (
                  <p className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-[#024526]">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#0C6460]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{nlMessage}</span>
                  </p>
                ) : null}
                {nlStatus === 'error' ? (
                  <p
                    id={emailErrorId}
                    role="alert"
                    className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
                  >
                    {nlMessage}
                  </p>
                ) : null}
              </div>
            </form>
          </div>
        </div>
          ) : null}
        </Section>
      ) : null}

      {/* 11. Closing Partners, Clients & Corporate Sponsors Carousel (docked directly above Footer) */}
      <PartnersSponsorsSection mode="home_carousel" id="home-partners-carousel" />
    </>
  );
}
