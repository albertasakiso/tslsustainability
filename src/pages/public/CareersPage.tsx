import { useCallback, useId, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  Clock,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  ButtonLink,
  CardSkeleton,
  CtaBand,
  EmptyState,
  PageHero,
  Section,
  SectionHeader,
} from '../../components/ui';
import { CareerApplicationDialog } from '../../components/sections/engage/CareerApplicationDialog';
import { CareerRoleDrawer } from '../../components/sections/engage/CareerRoleDrawer';
import { CareersPracticeSection } from '../../components/sections/engage/CareersPracticeSection';
import { mapEmploymentTypeToSchema } from '../../components/sections/engage/engageUtils';
import { useCms, type CareerOpeningRow } from '../../context/CmsContext';
import { formatDate, formatNumber } from '../../lib/format';
import { TSL_DEFAULT_LOGO_URL, TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

export function CareersPage() {
  const { careers, settings, loading } = useCms();
  const [searchParams, setSearchParams] = useSearchParams();
  const [applyingRole, setApplyingRole] = useState<CareerOpeningRow | null>(null);

  const searchId = useId();
  const deptSelectId = useId();
  const typeSelectId = useId();

  const selectedDept = searchParams.get('department') || 'all';
  const selectedType = searchParams.get('type') || 'all';
  const query = searchParams.get('q') || '';
  const activeRoleSlug = searchParams.get('role') || '';

  const departmentCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of careers) {
      const dept = c.department || 'General';
      counts.set(dept, (counts.get(dept) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [careers]);

  const employmentTypes = useMemo(() => {
    const set = new Set<string>();
    for (const c of careers) {
      if (c.employment_type) set.add(c.employment_type);
    }
    return Array.from(set).sort();
  }, [careers]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return careers.filter((role) => {
      const dept = role.department || 'General';
      if (selectedDept !== 'all' && dept !== selectedDept) return false;
      if (selectedType !== 'all' && role.employment_type !== selectedType) return false;
      if (!needle) return true;
      return `${role.title} ${dept} ${role.summary ?? ''} ${role.description ?? ''} ${role.location ?? ''} ${role.employment_type ?? ''}`
        .toLowerCase()
        .includes(needle);
    });
  }, [careers, selectedDept, selectedType, query]);

  const groupedByDepartment = useMemo(() => {
    const map = new Map<string, CareerOpeningRow[]>();
    for (const role of filtered) {
      const dept = role.department || 'General';
      const existing = map.get(dept);
      if (existing) existing.push(role);
      else map.set(dept, [role]);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  const drawerRole = useMemo(
    () => (activeRoleSlug ? careers.find((r) => r.slug === activeRoleSlug) ?? null : null),
    [careers, activeRoleSlug]
  );

  const updateParams = useCallback(
    (patch: Record<string, string | null>, replace = true) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, val] of Object.entries(patch)) {
        if (!val || val === 'all') next.delete(key);
        else next.set(key, val);
      }
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams]
  );

  const jobPostingJsonLd = useMemo(() => {
    if (careers.length === 0) return undefined;
    return careers.map((role) => ({
      '@context': 'https://schema.org',
      '@type': 'JobPosting',
      title: role.title,
      description: [role.summary, role.description].filter(Boolean).join(' ') || role.title,
      datePosted: role.created_at ? role.created_at.slice(0, 10) : undefined,
      validThrough: role.deadline || undefined,
      employmentType: mapEmploymentTypeToSchema(role.employment_type),
      url: `https://tslsustainability.com/careers?role=${encodeURIComponent(role.slug)}`,
      hiringOrganization: {
        '@type': 'Organization',
        name: settings.org_name || 'TSL Sustainability Ltd',
        sameAs: 'https://tslsustainability.com',
        logo: settings.logo_url || TSL_DEFAULT_LOGO_URL,
      },
      jobLocation: {
        '@type': 'Place',
        address: {
          '@type': 'PostalAddress',
          streetAddress:
            settings.address ||
            'HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates',
          addressLocality: 'Accra',
          addressCountry: 'GH',
        },
      },
    }));
  }, [careers, settings.org_name, settings.logo_url, settings.address]);

  usePageSeo({
    title: drawerRole ? `${drawerRole.title} — Careers` : 'Careers at TSL Sustainability',
    description: drawerRole?.summary
      ? drawerRole.summary
      : 'Browse published ESG advisory, IFRS reporting, research, executive education, events, communications, operations, graduate, and internship roles at TSL Sustainability in Accra, Ghana.',
    path: drawerRole ? `/careers?role=${encodeURIComponent(drawerRole.slug)}` : '/careers',
    image: `${TSL_STORAGE_PUBLIC_BASE}/academy/training-1.webp`,
    jsonLd: jobPostingJsonLd,
  });

  const hasActiveFilters = Boolean(query.trim() || selectedDept !== 'all' || selectedType !== 'all');

  const openPositionsSummary =
    careers.length > 0
      ? `Explore ${formatNumber(careers.length)} published positions across ESG advisory, TSL Academy, research, events, commercial development, operations, and early careers in Accra (Hybrid).`
      : 'Explore published advisory, research, executive education, operational, graduate, and internship roles anchored at our Accra office on a hybrid schedule.';

  return (
    <>
      <PageHero
        eyebrow="Careers & Practice"
        title="Careers at TSL Sustainability"
        lede={openPositionsSummary}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Careers' }]}
        mediaUrl={`${TSL_STORAGE_PUBLIC_BASE}/academy/training-1.webp`}
        mediaAlt="TSL Sustainability professionals collaborating during an executive session in Accra"
        actions={
          <a
            href="#open-positions"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#024526] shadow-[var(--shadow-xs)] transition-colors hover:bg-emerald-50"
          >
            View Open Positions
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </a>
        }
      />

      {/* How TSL Works — Accra Hybrid */}
      <Section tone="tint" padding="md" border="bottom" container="default">
        <CareersPracticeSection />
      </Section>

      {/* Open Positions Directory Grouped by Department */}
      <Section id="open-positions" tone="plain" padding="md" container="default">
        <SectionHeader
          eyebrow="Published Openings"
          title="Open Positions by Department"
          lede="Filter positions by department, employment type, or keyword. Select any role to review the full specification or submit your application."
          className="mb-6"
        />

        {/* Search & Filter Toolbar */}
        <search className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[var(--shadow-xs)] sm:p-5">
          <form onSubmit={(e) => e.preventDefault()} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-12">
              <div className="relative md:col-span-5">
                <label htmlFor={searchId} className="visually-hidden">
                  Search open career positions
                </label>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <input
                  id={searchId}
                  name="q"
                  type="search"
                  autoComplete="off"
                  enterKeyHint="search"
                  value={query}
                  onChange={(e) => updateParams({ q: e.target.value || null })}
                  placeholder="Search ESG analyst, GHG, finance, intern…"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-500"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => updateParams({ q: null })}
                    aria-label="Clear role search"
                    className="absolute top-1/2 right-0.5 inline-flex h-11 w-11 -translate-y-1/2 touch-manipulation items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                ) : null}
              </div>

              <div className="md:col-span-4">
                <label htmlFor={deptSelectId} className="visually-hidden">
                  Filter by department
                </label>
                <select
                  id={deptSelectId}
                  name="department"
                  value={selectedDept}
                  onChange={(e) => updateParams({ department: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                >
                  <option value="all">
                    All Departments ({formatNumber(careers.length)})
                  </option>
                  {departmentCounts.map(([dept, count]) => (
                    <option key={dept} value={dept}>
                      {dept} ({formatNumber(count)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <label htmlFor={typeSelectId} className="visually-hidden">
                  Filter by employment type
                </label>
                <select
                  id={typeSelectId}
                  name="type"
                  value={selectedType}
                  onChange={(e) => updateParams({ type: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900"
                >
                  <option value="all">All Employment Types</option>
                  {employmentTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Quick Department Filter Chips */}
            {departmentCounts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  aria-pressed={selectedDept === 'all'}
                  onClick={() => updateParams({ department: null })}
                  className={`inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                    selectedDept === 'all'
                      ? 'border-[#0C6460] bg-[#0C6460] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0C6460]/50'
                  }`}
                >
                  <span>All</span>
                  <span
                    className={`tabular-nums ${
                      selectedDept === 'all' ? 'text-emerald-100' : 'text-slate-600'
                    }`}
                  >
                    {formatNumber(careers.length)}
                  </span>
                </button>
                {departmentCounts.map(([dept, count]) => {
                  const active = selectedDept === dept;
                  return (
                    <button
                      key={dept}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateParams({ department: active ? null : dept })}
                      className={`inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-[#0C6460] bg-[#0C6460] text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-[#0C6460]/50 hover:text-[#0C6460]'
                      }`}
                    >
                      <span>{dept}</span>
                      <span
                        className={`tabular-nums ${active ? 'text-emerald-100' : 'text-slate-600'}`}
                      >
                        {formatNumber(count)}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </form>
        </search>

        {/* Result Count & Clear Action */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600 tabular-nums" role="status" aria-live="polite">
            Showing {formatNumber(filtered.length)} of {formatNumber(careers.length)} open{' '}
            {careers.length === 1 ? 'position' : 'positions'} across{' '}
            {formatNumber(groupedByDepartment.length)}{' '}
            {groupedByDepartment.length === 1 ? 'department' : 'departments'}
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={() => setSearchParams({}, { replace: true })}
              className="inline-flex min-h-11 touch-manipulation items-center px-2 text-xs font-semibold text-[#0C6460] underline-offset-4 hover:text-[#024526] hover:underline"
            >
              Clear all filters
            </button>
          ) : null}
        </div>

        {/* Grouped Department Sections */}
        <div className="mt-6">
          {loading && careers.length === 0 ? (
            <CardSkeleton count={6} />
          ) : groupedByDepartment.length === 0 ? (
            <EmptyState
              icon={<Briefcase className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
              title="No Positions Matched Your Search"
              description="Clear your active filters or search keyword to view all open positions at TSL Sustainability."
              actionLabel="Show All Open Roles"
              onAction={() => setSearchParams({}, { replace: true })}
            />
          ) : (
            <div className="space-y-10">
              {groupedByDepartment.map(([dept, roles]) => (
                <section key={dept} aria-label={`${dept} department openings`}>
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                    <h2 className="text-lg font-bold tracking-tight text-[#024526] sm:text-xl">
                      {dept}
                    </h2>
                    <Badge
                      tone="teal"
                      label={`${formatNumber(roles.length)} ${
                        roles.length === 1 ? 'opening' : 'openings'
                      }`}
                    />
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    {roles.map((role) => (
                      <article
                        key={role.id}
                        className="flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-[var(--shadow-xs)] transition-colors hover:border-[#0C6460]/45 sm:p-6"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          {role.employment_type ? (
                            <Badge label={role.employment_type} tone="slate" />
                          ) : null}
                          {role.location ? (
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                              <MapPin
                                className="h-4 w-4 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              {role.location}
                            </span>
                          ) : null}
                        </div>

                        <h3 className="mt-2 text-base font-bold text-slate-900 sm:text-lg">
                          <button
                            type="button"
                            onClick={() => updateParams({ role: role.slug }, false)}
                            className="inline-flex min-h-11 touch-manipulation items-center text-left transition-colors hover:text-[#0C6460]"
                          >
                            {role.title}
                          </button>
                        </h3>

                        {role.summary ? (
                          <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-slate-600">
                            {role.summary}
                          </p>
                        ) : null}

                        <div className="mt-auto pt-5">
                          {role.deadline ? (
                            <p className="mb-4 inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 tabular-nums">
                              <Clock
                                className="h-4 w-4 text-[#0C6460]"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              Applications close {formatDate(role.deadline)}
                            </p>
                          ) : null}

                          <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-4">
                            <Button
                              variant="secondary"
                              size="md"
                              onClick={() => updateParams({ role: role.slug }, false)}
                            >
                              Role Specification
                            </Button>
                            <Button
                              variant="primary"
                              size="md"
                              onClick={() => setApplyingRole(role)}
                              iconLeft={
                                <Briefcase className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              }
                            >
                              Apply Now
                            </Button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </Section>

      {/* General Recruitment Notice */}
      <Section tone="tint" padding="sm" border="top" container="default">
        <CtaBand
          eyebrow="People & Talent Desk"
          title="Questions About Recruitment or Early Careers"
          lede="For enquiries regarding current vacancies, the Graduate Analyst Programme, or university internship schedules, write to our Accra office."
          tone="forest"
          primaryAction={
            <ButtonLink to="/contact" variant="inverse">
              Contact Our Accra Desk
            </ButtonLink>
          }
          secondaryAction={
            <ButtonLink
              to="/privacy"
              variant="ghost"
              className="border border-white/25 text-white hover:bg-white/10 hover:text-white"
            >
              Read Privacy Policy
            </ButtonLink>
          }
        />
      </Section>

      {/* Deep-Linkable Role Specification Drawer */}
      <CareerRoleDrawer
        role={drawerRole}
        open={Boolean(drawerRole)}
        onClose={() => updateParams({ role: null }, true)}
        onApply={(role) => {
          updateParams({ role: null }, true);
          setApplyingRole(role);
        }}
      />

      {/* Application Modal Dialog */}
      <CareerApplicationDialog
        role={applyingRole}
        open={Boolean(applyingRole)}
        onClose={() => setApplyingRole(null)}
      />
    </>
  );
}
