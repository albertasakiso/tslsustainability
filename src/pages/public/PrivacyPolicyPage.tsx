import { Link } from 'react-router-dom';
import { Mail, ShieldCheck } from 'lucide-react';
import {
  ButtonLink,
  Container,
  PageHero,
  Prose,
  Section,
} from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { normalizePhoneHref } from '../../lib/format';
import { normalizeGhanaPostGps } from '../../lib/ghanaPostGps';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

export function PrivacyPolicyPage() {
  const { settings, contactVisibility } = useCms();

  usePageSeo({
    title: 'Data Protection and Privacy Policy',
    description:
      'Privacy and personal data processing policy of TSL Sustainability Ltd and TSL Academy under the Ghana Data Protection Act, 2012 (Act 843).',
    path: '/privacy',
    jsonLd: [
      buildWebPageJsonLd({
        type: 'WebPage',
        name: 'Data Protection and Privacy Policy',
        description:
          'Personal data processing policy of TSL Sustainability Ltd under Ghana Act 843.',
        path: '/privacy',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Privacy Policy', path: '/privacy' },
      ]),
    ],
  });

  const visibleEmail = contactVisibility.show_email ? settings.primary_email?.trim() || '' : '';
  const visiblePhones = Array.from(
    new Set(
      [
        contactVisibility.show_support_phone ? settings.support_phone?.trim() : '',
        contactVisibility.show_secondary_phone ? settings.secondary_phone?.trim() : '',
        contactVisibility.show_tertiary_phone ? settings.tertiary_phone?.trim() : '',
      ].filter((p): p is string => Boolean(p))
    )
  );
  const visibleAddress = contactVisibility.show_address ? settings.address?.trim() || '' : '';
  const visibleGhanaPostGps = contactVisibility.show_ghana_post_gps
    ? normalizeGhanaPostGps(settings.ghana_post_gps)
    : '';

  return (
    <>
      <PageHero
        eyebrow="Governance and Compliance"
        title="Data Protection and Privacy Policy"
        lede="This policy explains how TSL Sustainability Ltd and TSL Academy collect, process, retain, and safeguard personal data in compliance with the Ghana Data Protection Act, 2012 (Act 843)."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Privacy Policy' }]}
        compact
      />

      <Section tone="plain" padding="md">
        <Container size="narrow">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
            <div className="mb-8 flex items-start gap-3.5 rounded-xl border border-[#0C6460]/25 bg-[#EFFDFC] p-5 text-sm text-[#024526]">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-[#0C6460]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">
                  Data Controller: <span translate="no">{settings.org_name} Ltd</span>
                </p>
                <p className="mt-1 text-slate-700">
                  {visibleAddress ? `${visibleAddress}. ` : ''}
                  {visibleGhanaPostGps ? (
                    <>
                      GhanaPostGPS:{' '}
                      <code
                        translate="no"
                        className="rounded border border-[#0C6460]/25 bg-white px-1.5 py-0.5 font-mono text-xs font-semibold text-[#024526] tabular-nums"
                      >
                        {visibleGhanaPostGps}
                      </code>
                      {'. '}
                    </>
                  ) : null}
                  Policy version 2026-12, applicable to{' '}
                  <span translate="no">tslsustainability.com</span>, TSL Academy registrations,
                  certificate verification, career applications, and advisory enquiries.
                </p>
              </div>
            </div>

            <Prose>
              <h2 id="scope">1. Scope and Regulatory Basis</h2>
              <p>
                TSL Sustainability Ltd processes personal information strictly in accordance with
                the principles of accountability, lawfulness, purpose specification, accuracy, and
                security safeguards set out under the Ghana Data Protection Act, 2012 (Act 843).
                This notice applies to visitors, workshop delegates, corporate nomination
                coordinators, advisory clients, certificate verifiers, and job applicants.
              </p>

              <h2 id="data-collected">2. Categories of Personal Data Processed</h2>
              <p>
                We collect only personal data that is directly relevant to delivering advisory
                mandates, TSL Academy executive training, event operations, and recruitment.
              </p>
              <p>
                For event and workshop registrations, we record each delegate’s full name, work
                email address, telephone number, organization, job title, attendance mode, optional
                dietary or accessibility notes, invoice numbers, and payment transaction references.
                On-site check-in records and issued certificate codes are maintained to verify
                attendance and validate credentials at the public verification registry.
              </p>
              <p>
                For advisory requests for proposals, general enquiries, and technical briefing
                subscriptions, we record contact details, institutional sector information, and the
                enquiry narrative submitted through our forms. For career applications, we process
                applicant contact details, cover notes, and linked curriculum vitae or professional
                profiles.
              </p>

              <h2 id="lawful-purpose">3. Lawful Basis and Purpose of Processing</h2>
              <p>
                Personal data is processed to fulfil contracts for executive workshops and advisory
                engagements, issue statutory invoices and receipts, verify attendance and digital
                credentials, respond to requests for proposals, evaluate recruitment applications,
                and maintain platform security. Optional technical briefings, SMS reminders, and
                promotional updates are sent only where explicit opt-in consent has been recorded
                and may be withdrawn at any time.
              </p>

              <h2 id="processors">4. Payment, Messaging, and Infrastructure Processors</h2>
              <p>
                Online card and Mobile Money payments are handled by PCI-DSS compliant payment
                gateways configured by TSL Sustainability, including Paystack Ghana, Hubtel,
                Flutterwave, or Stripe. TSL Sustainability does not collect, view, or store raw
                payment card numbers or Mobile Money PINs on its servers.
              </p>
              <p>
                Transactional registration confirmations, calendar invitations, and opted-in SMS
                reminders are delivered via configured email and SMS providers. Core application
                records are hosted in encrypted PostgreSQL infrastructure protected by transport
                layer security (TLS), role-based access controls, Row-Level Security policies, and
                administrative audit trails.
              </p>

              <h2 id="verification-registry">5. Public Certificate Verification Registry</h2>
              <p>
                To allow employers, regulators, and audit committees to confirm credentials issued
                by TSL Academy, entering a unique certificate code on the verification page displays
                the recipient’s full name, organization, programme title, completion and issue
                dates, and validity status. Personal email addresses, telephone numbers, and payment
                records are never exposed on the verification endpoint.
              </p>

              <h2 id="retention-rights">6. Retention Periods and Data Subject Rights</h2>
              <p>
                Accounting, invoicing, and credential issuance records are retained for periods
                required under Ghanaian corporate, tax, and professional accreditation rules.
                Recruitment submissions and general enquiries are reviewed periodically and removed
                once no longer required for their stated purpose.
              </p>
              <p>
                Under Act 843, you may request confirmation of the personal data we hold about you,
                request correction of inaccurate records, withdraw consent for email or SMS
                communications, or request erasure where statutory retention obligations do not
                prevent removal. For full details on browser storage, consult our{' '}
                <Link to="/cookies">Cookie Policy</Link>.
              </p>

              <h2 id="contact">7. Data Protection Contact</h2>
              <p>
                Direct all data protection enquiries, access requests, or opt-out notices to the
                TSL Sustainability office
                {visibleAddress ? ` at ${visibleAddress}` : ''}
                {visibleGhanaPostGps ? (
                  <>
                    {' '}
                    (GhanaPostGPS:{' '}
                    <code translate="no" className="font-mono font-semibold tabular-nums">
                      {visibleGhanaPostGps}
                    </code>
                    )
                  </>
                ) : null}
                {visibleEmail ? (
                  <>
                    , by email at <a href={`mailto:${visibleEmail}`}>{visibleEmail}</a>
                  </>
                ) : null}
                {visiblePhones.length > 0 ? (
                  <>
                    , or by telephone on{' '}
                    {visiblePhones.map((p, idx) => (
                      <span key={p}>
                        {idx > 0 ? (idx === visiblePhones.length - 1 ? ' or ' : ', ') : ''}
                        <a href={normalizePhoneHref(p)} className="tabular-nums">
                          {p}
                        </a>
                      </span>
                    ))}
                  </>
                ) : null}
                {!visibleAddress && !visibleGhanaPostGps && !visibleEmail && visiblePhones.length === 0 ? (
                  <>
                    {' '}
                    via our <Link to="/contact">Contact Desk</Link>
                  </>
                ) : null}
                .
              </p>
            </Prose>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6">
              <ButtonLink
                to={
                  visibleEmail
                    ? `mailto:${visibleEmail}?subject=Data%20Protection%20Request`
                    : '/contact'
                }
                variant="primary"
                iconLeft={<Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                Contact Data Protection Desk
              </ButtonLink>
              <div className="flex flex-wrap gap-4 text-sm font-semibold text-[#0C6460]">
                <Link to="/cookies" className="hover:underline">
                  Cookie Policy
                </Link>
                <Link to="/terms" className="hover:underline">
                  Terms of Use
                </Link>
                <Link to="/accessibility" className="hover:underline">
                  Accessibility Statement
                </Link>
              </div>
            </div>
          </div>
        </Container>
      </Section>
    </>
  );
}
