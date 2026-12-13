import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { AdCampaignEngine } from '../../components/ads/AdCampaignEngine';
import { HomeAcademySection } from '../../components/sections/core/HomeAcademySection';
import { HomeCredibilityBand } from '../../components/sections/core/HomeCredibilityBand';
import { HomeEventsSection } from '../../components/sections/core/HomeEventsSection';
import { HomeInsightsSection } from '../../components/sections/core/HomeInsightsSection';
import { HomeRegulatoryTeaser } from '../../components/sections/core/HomeRegulatoryTeaser';
import { HomeSummitSection } from '../../components/sections/core/HomeSummitSection';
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
import { asRecordArray, formatNumber } from '../../lib/format';
import { TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { buildOrganizationJsonLd, usePageSeo } from '../../lib/seo';

const FALLBACK_HERO_FACTS = [
  { label: 'Accreditation', value: 'ISSB Training Partner' },
  { label: 'Mandatory SPIE Effective Date', value: '1 January 2027 (ICAG Roadmap)' },
  { label: 'Delivery Modes', value: 'In-Person, Virtual & Hybrid' },
  { label: 'Headquarters', value: 'Accra, Ghana' },
];

const FALLBACK_HERO_BODY =
  'TSL Sustainability partners with boards, finance leaders, regulators, and corporate reporting teams to prepare decision-useful sustainability disclosures ahead of Ghana’s mandatory IFRS S1 and S2 adoption timeline.';

export function HomePage() {
  const {
    settings,
    getSection,
    services,
    events,
    programs,
    articles,
    media,
    loading,
    openEventRegistration,
  } = useCms();

  const hero = getSection('home', 'hero');
  const spotlight = getSection('home', 'workshop_spotlight');
  const reasons = getSection('home', 'partner_reasons');
  const academySection = getSection('home', 'academy_overview');
  const summit = getSection('home', 'summit_showcase');
  const partnersSection = getSection('about', 'partners_and_ecosystem');
  const roadmapSection = getSection('esg', 'ghana_ifrs_roadmap');

  const cmsHeroFacts = asRecordArray<{ label?: string; value?: string }>(hero?.items);
  const heroMetaItems = cmsHeroFacts.length > 0 ? cmsHeroFacts : FALLBACK_HERO_FACTS;
  const reasonItems = asRecordArray<{ title?: string; description?: string }>(reasons?.items);

  const upcomingEvents = events
    .filter((e) => e.status === 'registration_open' || e.status === 'published')
    .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())
    .slice(0, 3);

  const featuredServices = services.slice(0, 6);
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
    jsonLd: buildOrganizationJsonLd(settings),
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
          setNlStatus('error');
          setNlMessage(
            result.error ||
              'Subscription could not be recorded at this time. Please retry or email info@tslsustainability.com.'
          );
          if (result.code !== 'rate_limited') {
            void nlGuard.resetChallenge(true);
          }
        }
        return;
      }
      setNlStatus('success');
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
              <p className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-[#0C6460]/70 px-3.5 py-1.5 text-xs font-semibold tracking-[0.12em] text-emerald-50 uppercase">
                <ShieldCheck
                  className="h-4 w-4 shrink-0 text-amber-200"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{hero?.eyebrow || 'TSL Sustainability & TSL Academy — ISSB Training Partner'}</span>
              </p>

              <h1
                id="main-content"
                tabIndex={-1}
                className="mt-5 text-3xl font-bold tracking-tight text-white sm:text-5xl lg:text-[3.25rem]"
              >
                {hero?.title || 'Tomorrow’s Prosperity, Today’s Responsibility'}
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-emerald-50/95 sm:text-lg">
                {hero?.subtitle ||
                  'ESG strategy, IFRS S1 & S2 sustainability reporting, Scope 1 & 2 greenhouse gas accounting, limited assurance readiness, and ISSB Training Partner executive education across Ghana and Africa.'}
              </p>

              {(hero ? hero.body : FALLBACK_HERO_BODY) ? (
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-emerald-100/85">
                  {hero ? hero.body : FALLBACK_HERO_BODY}
                </p>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <ButtonLink
                  to={hero?.cta_primary_url || '/events/ifrs-s1-s2-preparers-workshop-dec-2026'}
                  variant="inverse"
                  size="lg"
                  iconRight={
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  }
                >
                  {hero?.cta_primary_label || 'Register for IFRS S1 & S2 Workshop'}
                </ButtonLink>

                <ButtonLink
                  to={hero?.cta_secondary_url || '/services'}
                  variant="ghost"
                  size="lg"
                  className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                >
                  {hero?.cta_secondary_label || 'Explore Advisory Services'}
                </ButtonLink>
              </div>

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
                    className="inline-flex min-h-11 items-center px-1 font-semibold text-amber-200 underline-offset-4 transition-colors hover:text-white hover:underline"
                  >
                    Verify Certificate
                  </Link>
                </figcaption>
              </figure>

              <AdCampaignEngine placement="hero_spotlight" />
            </div>
          </div>
        </Container>
      </section>

      {/* 2. Restrained Institutional Partners & Summit Sponsors Band */}
      <HomeCredibilityBand partnersSection={partnersSection} />

      {/* 3. Advisory Services Overview */}
      <Section tone="plain" padding="md" container="default">
        <SectionHeader
          eyebrow="Advisory Practice Areas"
          title="Technical ESG & Sustainability Services"
          lede="Structured advisory mandates assisting corporate boards, finance teams, and sustainability officers from materiality review through ISSA 5000 limited assurance readiness."
          action={
            <ButtonLink
              to="/services"
              variant="link"
              className="min-h-11 py-2"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Explore All {formatNumber(services.length || 9)} Practices
            </ButtonLink>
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

        <AdCampaignEngine placement="inline_banner" />
      </Section>

      {/* 4. TSL Academy Feature Block with Delivery Modes */}
      <HomeAcademySection academySection={academySection} programs={programs} loading={loading} />

      {/* 5. Upcoming Events & Flagship Workshop Spotlight */}
      <HomeEventsSection
        spotlight={spotlight}
        upcomingEvents={upcomingEvents}
        loading={loading}
        onRegister={openEventRegistration}
      />

      {/* 6. 2025 Africa Global ESG Summit Story & Gallery Mosaic */}
      <HomeSummitSection summit={summit} photos={galleryPreview} />

      {/* 7. Regulatory Timeline Teaser (ICAG 2027 / 2028) */}
      <HomeRegulatoryTeaser roadmap={roadmapSection} />

      {/* 8. Institutional Practice Overview (CMS-managed) */}
      {reasons ? (
        <Section tone="plain" padding="md" border="bottom" container="default" className="bg-white">
          <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="min-w-0 lg:col-span-5">
              <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                {reasons.eyebrow || 'Institutional Practice'}
              </p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                {reasons.title}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-700 sm:text-base">
                {reasons.body || reasons.subtitle}
              </p>
              {reasons.media_url ? (
                <MediaFrame
                  src={reasons.media_url}
                  alt={reasons.media_alt || 'TSL Sustainability executive facilitation session'}
                  ratio="3/2"
                  width={640}
                  height={426}
                  className="mt-6"
                />
              ) : null}
              <div className="mt-6 flex flex-wrap gap-3">
                <ButtonLink
                  to={reasons.cta_primary_url || '/about'}
                  variant="secondary"
                  size="sm"
                  iconRight={
                    <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  }
                >
                  {reasons.cta_primary_label || 'About Our Leadership'}
                </ButtonLink>
              </div>
            </div>

            <ol role="list" className="grid gap-5 sm:grid-cols-2 lg:col-span-7">
              {reasonItems.map((item, idx) => (
                <li
                  key={`${item.title}-${idx}`}
                  className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-[var(--surface-page)] p-6"
                >
                  <span className="font-mono text-xs font-semibold text-[#0C6460] tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <h3 className="mt-3 text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </Section>
      ) : null}

      {/* 9. Latest Technical Memos & Insights */}
      <HomeInsightsSection articles={articles} loading={loading} />

      {/* 10. Consultation CTA Band & Technical Memos Briefing Subscription */}
      <Section tone="plain" padding="md" container="default">
        <CtaBand
          eyebrow="Advisory & Corporate Training"
          title="Prepare Your Organization for Mandatory IFRS S1 & S2 Reporting"
          lede="Speak with our Accra advisory desk regarding gap assessments, Scope 1 and 2 emissions accounting, ISSA 5000 pre-assurance preparation, or in-house TSL Academy cohorts."
          tone="forest"
          primaryAction={
            <ButtonLink
              to="/contact?tab=rfp"
              variant="inverse"
              size="lg"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Request Technical Proposal
            </ButtonLink>
          }
          secondaryAction={
            <ButtonLink
              to="/contact"
              variant="ghost"
              size="lg"
              className="border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
            >
              Contact Accra Office
            </ButtonLink>
          }
        />

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-8">
          <div className="grid items-center gap-8 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-5">
              <p className="inline-flex items-center gap-2 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Technical Memos &amp; Cohort Notices</span>
              </p>
              <h2 className="mt-2 text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                Receive Ghana IFRS&nbsp;S1 &amp; S2 Regulatory Briefings
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                Receive ICAG implementation updates, <span translate="no">TSL Academy</span>{' '}
                technical memos on Scope&nbsp;1 and&nbsp;2 disclosures, and upcoming workshop
                enrolment dates.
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
                  Subscribe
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
      </Section>
    </>
  );
}
