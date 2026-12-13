import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  Compass,
  GraduationCap,
  Home,
  Mail,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { Button, ButtonLink, Container, Section } from '../../components/ui';
import { useCms } from '../../context/CmsContext';
import { usePageSeo } from '../../lib/seo';

const HELPFUL_LINKS = [
  {
    to: '/services',
    title: 'ESG Advisory Services',
    description: 'IFRS S1 & S2 reporting, Scope 1 & 2 GHG accounting, and ISSA 5000 readiness.',
    icon: Compass,
  },
  {
    to: '/academy',
    title: 'TSL Academy Programmes',
    description: 'ISSB Training Partner courses delivered in person, virtually, and in hybrid cohorts.',
    icon: GraduationCap,
  },
  {
    to: '/events',
    title: 'Workshops & Summits',
    description: 'Upcoming executive cohorts open for individual and corporate group registration.',
    icon: Calendar,
  },
  {
    to: '/esg',
    title: 'ESG Knowledge Hub',
    description: 'Ghana ICAG 2027 and 2028 mandatory IFRS S1/S2 adoption milestones.',
    icon: BookOpen,
  },
  {
    to: '/verify',
    title: 'Verify a Certificate',
    description: 'Confirm the authenticity of any TSL Academy credential by its unique code.',
    icon: ShieldCheck,
  },
  {
    to: '/contact',
    title: 'Contact & RFP Desk',
    description: 'Reach our Accra office for advisory proposals or corporate training requests.',
    icon: Mail,
  },
];

export function NotFoundPage() {
  const { openSearch } = useCms();
  const [query, setQuery] = useState('');
  const searchInputId = useId();

  usePageSeo({
    title: 'Page Not Found (404)',
    description:
      'The requested page could not be located on tslsustainability.com. Search published services, TSL Academy programmes, events, or technical memos.',
    noIndex: true,
  });

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    openSearch(query.trim());
  }

  return (
    <Section tone="plain" padding="lg">
      <Container size="narrow">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)] sm:p-10">
          <p className="font-mono text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
            HTTP 404 · Page Not Found
          </p>
          <h1
            id="main-content"
            tabIndex={-1}
            className="mt-3 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl"
          >
            The page you requested could not be found
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600">
            The address may have been mistyped or moved during our platform upgrade. Search the
            published TSL Sustainability and TSL Academy catalogue below or proceed to one of the
            primary sections.
          </p>

          {/* Direct Search Entry */}
          <search className="mt-7">
            <form onSubmit={handleSearchSubmit} className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <label htmlFor={searchInputId} className="visually-hidden">
                  Search TSL Sustainability and TSL Academy
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id={searchInputId}
                  name="q"
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search IFRS S1, workshops, services, careers…"
                  enterKeyHint="search"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-4 pl-10 text-sm text-slate-900"
                />
              </div>
              <Button type="submit" variant="primary" size="md">
                Search Site
              </Button>
            </form>
          </search>

          {/* Helpful Section Directory */}
          <div className="mt-9 border-t border-slate-200 pt-8">
            <h2 className="text-sm font-semibold tracking-[0.12em] text-slate-500 uppercase">
              Primary Sections
            </h2>
            <ul role="list" className="mt-4 grid gap-3 sm:grid-cols-2">
              {HELPFUL_LINKS.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <Link
                      to={item.to}
                      className="group flex h-full items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 transition-colors hover:border-[#0C6460]/35 hover:bg-[#EFFDFC]/70"
                    >
                      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-[#0C6460] shadow-[var(--shadow-xs)]">
                        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 group-hover:text-[#0C6460]">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                          {item.description}
                        </p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <ButtonLink
              to="/"
              variant="primary"
              iconLeft={<Home className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Return to Homepage
            </ButtonLink>
            <ButtonLink
              to="/events"
              variant="secondary"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Browse Upcoming Events
            </ButtonLink>
          </div>
        </div>
      </Container>
    </Section>
  );
}
