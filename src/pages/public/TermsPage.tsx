import { Link } from 'react-router-dom';
import { Container, PageHero, Prose, Section } from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { buildBreadcrumbJsonLd, buildWebPageJsonLd, usePageSeo } from '../../lib/seo';

export function TermsPage() {
  const { settings } = useCms();

  usePageSeo({
    title: 'Terms of Use',
    description:
      'Terms governing access to tslsustainability.com, TSL Academy workshop registrations, delegate payments, certificate verification, and published technical guidance.',
    path: '/terms',
    jsonLd: [
      buildWebPageJsonLd({
        type: 'WebPage',
        name: 'Terms of Use',
        description:
          'Terms governing access to tslsustainability.com and TSL Academy programme registrations.',
        path: '/terms',
      }),
      buildBreadcrumbJsonLd([
        { name: 'Home', path: '/' },
        { name: 'Terms of Use', path: '/terms' },
      ]),
    ],
  });

  const email = settings.primary_email || 'info@tslsustainability.com';

  return (
    <>
      <PageHero
        eyebrow="Institutional Terms"
        title="Terms of Use"
        lede="Conditions governing use of the TSL Sustainability web platform, TSL Academy programme registrations, payment processing, and technical publications."
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Terms of Use' }]}
        compact
      />

      <Section tone="plain" padding="md">
        <Container size="narrow">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
            <Prose>
              <h2 id="acceptance">1. Application of These Terms</h2>
              <p>
                By accessing <span translate="no">tslsustainability.com</span>, registering for a
                TSL Academy workshop or summit, verifying a certificate, or submitting a request for
                proposal, you agree to these Terms of Use on behalf of yourself or the institution
                you represent. These terms are governed by the laws of the Republic of Ghana.
              </p>

              <h2 id="advisory-materials">2. Technical Publications and Advisory Scope</h2>
              <p>
                Technical memos, ESG Hub guidance, regulatory summaries of the Institute of
                Chartered Accountants, Ghana (ICAG) IFRS S1 and IFRS S2 adoption roadmap, and sample
                checklists published on this website are provided for general professional
                information. They do not constitute formal audit opinions, legal advice, or a
                binding advisory engagement until a separate written engagement letter is executed
                with TSL Sustainability Ltd.
              </p>

              <h2 id="academy-registrations">3. TSL Academy Registrations and Delegate Fees</h2>
              <p>
                Event and workshop seats are confirmed upon receipt of cleared online payment
                through our configured payment gateways or confirmation of corporate bank transfer
                settlement against an issued proforma invoice. Early-bird and seasonal tuition rates
                apply strictly to bookings settled on or before the published deadline. Corporate
                group reductions apply automatically where the minimum number of delegates from the
                same organization is registered under a single booking.
              </p>
              <p>
                Organizations that are unable to send a nominated delegate may request a written
                delegate substitution prior to workshop commencement by contacting the Accra
                coordination desk at <a href={`mailto:${email}`}>{email}</a>. Refunds, deferrals to
                subsequent cohorts, or event rescheduling are administered according to the written
                programme terms issued on the registration invoice.
              </p>

              <h2 id="credentials">4. Certificates and Verification</h2>
              <p>
                TSL Academy issues Certificates of Participation or Completion solely to delegates
                whose attendance and programme requirements have been recorded. Each certificate
                carries a unique verification code linked to our public verification portal. Altering,
                forging, or misrepresenting a TSL Academy credential is strictly prohibited and
                results in immediate revocation of the credential record.
              </p>

              <h2 id="intellectual-property">5. Intellectual Property</h2>
              <p>
                All training workbooks, IFRS S1 and S2 disclosure templates, slide decks, research
                briefs, photographs, and brand assets published by TSL Sustainability Ltd remain the
                intellectual property of TSL Sustainability Ltd or its named institutional partners.
                Registered delegates may use workshop templates internally within their own
                organization for reporting preparation, but may not resell, republish, or
                redistribute materials commercially without written permission.
              </p>

              <h2 id="acceptable-use">6. Acceptable Use and Platform Integrity</h2>
              <p>
                Visitors and automated systems must not attempt to bypass access controls, probe
                restricted administrative routes, harvest personal information, or submit abusive
                automated requests. Machine-readable discovery endpoints (including{' '}
                <code>/llms.txt</code>, <code>/sitemap.xml</code>, <code>/.well-known/mcp.json</code>
                , and <code>/api/mcp</code>) are provided for legitimate indexing and authorised
                agent queries subject to fair-use rate limits.
              </p>

              <h2 id="updates">7. Amendments and Enquiries</h2>
              <p>
                TSL Sustainability Ltd may update these Terms of Use periodically to reflect changes
                in services, payment providers, or Ghanaian regulatory requirements. Questions
                regarding these terms may be sent to <a href={`mailto:${email}`}>{email}</a> or
                submitted through the <Link to="/contact">Contact page</Link>.
              </p>
            </Prose>

            <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-6 text-sm font-semibold text-[#0C6460]">
              <Link to="/privacy" className="hover:underline">
                Privacy Policy
              </Link>
              <Link to="/cookies" className="hover:underline">
                Cookie Policy
              </Link>
              <Link to="/accessibility" className="hover:underline">
                Accessibility Statement
              </Link>
            </div>
          </div>
        </Container>
      </Section>
    </>
  );
}
