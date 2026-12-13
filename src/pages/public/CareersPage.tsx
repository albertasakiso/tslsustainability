import { useCallback, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Briefcase, Clock, MapPin } from 'lucide-react';
import {
  Badge,
  Button,
  ButtonLink,
  CardSkeleton,
  CtaBand,
  EmptyState,
  ListControlsBar,
  PageHero,
  Pagination,
  Section,
  SectionHeader,
  type ListActiveChip,
} from '../../components/ui';
import { CareerApplicationDialog } from '../../components/sections/engage/CareerApplicationDialog';
import { CareerRoleDrawer } from '../../components/sections/engage/CareerRoleDrawer';
import { CareersPracticeSection } from '../../components/sections/engage/CareersPracticeSection';
import { mapEmploymentTypeToSchema } from '../../components/sections/engage/engageUtils';
import { useCms, type CareerOpeningRow } from '../../context/CmsContext';
import { prefersReducedMotion } from '../../lib/a11y';
import { resolveCmsCta } from '../../lib/cmsSafety';
import { formatDate, formatNumber } from '../../lib/format';
import { TSL_DEFAULT_LOGO_URL, TSL_STORAGE_PUBLIC_BASE } from '../../lib/mediaDefaults';
import { usePageSeo } from '../../lib/seo';

const CAREER_PAGE_SIZE_OPTIONS = [8, 12, 24] as const;
const DEFAULT_CAREER_PAGE_SIZE = 8;

type CareerSortKey = 'department' | 'title_asc' | 'deadline_asc' | 'newest';

const CAREER_SORT_OPTIONS: { value: CareerSortKey; label: string }[] = [
  { value: 'department', label: 'Department A–Z' },
  { value: 'title_asc', label: 'Role Title A–Z' },
  { value: 'deadline_asc', label: 'Closing Soonest' },
  { value: 'newest', label: 'Recently Posted' },
];

function extractRequirementsText(raw: CareerOpeningRow['requirements']): string {
  if (!raw) return '';
  if (Array.isArray(raw)) {
    return raw.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join(' ');
  }
  if (typeof raw === 'string') return raw;
  return JSON.stringify(raw);
}

function parseCareerSort(raw: string | null): CareerSortKey {
  if (raw === 'title_asc' || raw === 'deadline_asc' || raw === 'newest') return raw;
  return 'department';
}

function parseCareerPageSize(raw: string | null): number {
  const n = Number(raw);
  return (CAREER_PAGE_SIZE_OPTIONS as readonly number[]).includes(n) ? n : DEFAULT_CAREER_PAGE_SIZE;
}

function parsePositivePage(raw: string | null): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

export function CareersPage() {
  const { careers, settings, loading, getSection, isSectionVisible } = useCms();
  const { slug: routeRoleSlug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [applyingRole, setApplyingRole] = useState<CareerOpeningRow | null>(null);
  const resultsTopRef = useRef<HTMLDivElement>(null);

  const heroSection = getSection('careers', 'hero');
  const practiceSection = getSection('careers', 'practice_overview');
  const showPracticeSection = isSectionVisible('careers', 'practice_overview');
  const heroPrimaryCta = resolveCmsCta(heroSection, 'primary', {
    label: 'View Open Positions',
    url: '#open-positions',
  });

  const selectedDept = searchParams.get('department') || 'all';
  const selectedType = searchParams.get('type') || 'all';
  const query = searchParams.get('q') || '';
  const sortBy = parseCareerSort(searchParams.get('sort'));
  const pageSize = parseCareerPageSize(searchParams.get('per_page'));
  const rawPage = parsePositivePage(searchParams.get('page'));
  const activeRoleSlug = searchParams.get('role') || routeRoleSlug || '';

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
      const reqText = extractRequirementsText(role.requirements);
      return `${role.title} ${dept} ${role.summary ?? ''} ${role.description ?? ''} ${role.location ?? ''} ${role.employment_type ?? ''} ${reqText}`
        .toLowerCase()
        .includes(needle);
    });
  }, [careers, selectedDept, selectedType, query]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => {
      if (sortBy === 'title_asc') {
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'deadline_asc') {
        const aTime = a.deadline ? Date.parse(a.deadline) : Number.POSITIVE_INFINITY;
        const bTime = b.deadline ? Date.parse(b.deadline) : Number.POSITIVE_INFINITY;
        const aVal = Number.isNaN(aTime) ? Number.POSITIVE_INFINITY : aTime;
        const bVal = Number.isNaN(bTime) ? Number.POSITIVE_INFINITY : bTime;
        if (aVal !== bVal) return aVal - bVal;
        return a.title.localeCompare(b.title);
      }
      if (sortBy === 'newest') {
        const aTime = a.created_at ? Date.parse(a.created_at) : 0;
        const bTime = b.created_at ? Date.parse(b.created_at) : 0;
        if (aTime !== bTime) return bTime - aTime;
        return a.title.localeCompare(b.title);
      }
      const deptCmp = (a.department || 'General').localeCompare(b.department || 'General');
      if (deptCmp !== 0) return deptCmp;
      return a.title.localeCompare(b.title);
    });
    return list;
  }, [filtered, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(rawPage, totalPages);

  const paginatedRoles = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return sorted.slice(start, start + pageSize);
  }, [sorted, safePage, pageSize]);

  const groupedByDepartment = useMemo(() => {
    const map = new Map<string, CareerOpeningRow[]>();
    for (const role of paginatedRoles) {
      const dept = role.department || 'General';
      const existing = map.get(dept);
      if (existing) existing.push(role);
      else map.set(dept, [role]);
    }
    const entries = Array.from(map.entries());
    if (sortBy === 'department') {
      entries.sort((a, b) => a[0].localeCompare(b[0]));
    }
    return entries;
  }, [paginatedRoles, sortBy]);

  const matchedDepartmentCount = useMemo(() => {
    const set = new Set<string>();
    for (const role of sorted) {
      set.add(role.department || 'General');
    }
    return set.size;
  }, [sorted]);

  const drawerRole = useMemo(
    () => (activeRoleSlug ? careers.find((r) => r.slug === activeRoleSlug) ?? null : null),
    [careers, activeRoleSlug]
  );

  const updateParams = useCallback(
    (patch: Record<string, string | null>, replace = true) => {
      const next = new URLSearchParams(searchParams);
      for (const [key, val] of Object.entries(patch)) {
        if (!val || (key !== 'q' && val === 'all')) next.delete(key);
        else next.set(key, val);
      }
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams]
  );

  const closeRoleDrawer = useCallback(() => {
    const next = new URLSearchParams(searchParams);
    next.delete('role');
    if (routeRoleSlug) {
      const qs = next.toString();
      navigate(qs ? `/careers?${qs}` : '/careers', { replace: true });
      return;
    }
    setSearchParams(next, { replace: true });
  }, [navigate, routeRoleSlug, searchParams, setSearchParams]);

  const scrollToResultsTop = useCallback(() => {
    const el = resultsTopRef.current;
    if (!el) return;
    el.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      updateParams({ page: nextPage <= 1 ? null : String(nextPage) }, false);
      scrollToResultsTop();
    },
    [updateParams, scrollToResultsTop]
  );

  const handlePageSizeChange = useCallback(
    (nextSize: number) => {
      updateParams(
        {
          per_page: nextSize === DEFAULT_CAREER_PAGE_SIZE ? null : String(nextSize),
          page: null,
        },
        true
      );
    },
    [updateParams]
  );

  const clearAllFilters = useCallback(() => {
    updateParams(
      {
        q: null,
        department: null,
        type: null,
        sort: null,
        page: null,
      },
      true
    );
  }, [updateParams]);

  const activeChips = useMemo<ListActiveChip[]>(() => {
    const chips: ListActiveChip[] = [];
    if (query.trim()) {
      chips.push({
        key: 'q',
        label: `Search: “${query.trim()}”`,
        onRemove: () => updateParams({ q: null, page: null }),
      });
    }
    if (selectedDept !== 'all') {
      chips.push({
        key: 'department',
        label: `Department: ${selectedDept}`,
        onRemove: () => updateParams({ department: null, page: null }),
      });
    }
    if (selectedType !== 'all') {
      chips.push({
        key: 'type',
        label: `Type: ${selectedType}`,
        onRemove: () => updateParams({ type: null, page: null }),
      });
    }
    if (sortBy !== 'department') {
      const sortLabel = CAREER_SORT_OPTIONS.find((opt) => opt.value === sortBy)?.label ?? sortBy;
      chips.push({
        key: 'sort',
        label: `Sorted: ${sortLabel}`,
        onRemove: () => updateParams({ sort: null, page: null }),
      });
    }
    return chips;
  }, [query, selectedDept, selectedType, sortBy, updateParams]);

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

  const openPositionsSummary =
    careers.length > 0
      ? `Explore ${formatNumber(careers.length)} published positions across ESG advisory, TSL Academy, research, events, commercial development, operations, and early careers in Accra (Hybrid).`
      : 'Explore published advisory, research, executive education, operational, graduate, and internship roles anchored at our Accra office on a hybrid schedule.';

  const startIdx = sorted.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(safePage * pageSize, sorted.length);
  const summaryText =
    sorted.length === 0
      ? `No matching roles out of ${formatNumber(careers.length)} published positions`
      : `Showing ${formatNumber(startIdx)}–${formatNumber(endIdx)} of ${formatNumber(sorted.length)} open ${sorted.length === 1 ? 'position' : 'positions'} across ${formatNumber(matchedDepartmentCount)} ${matchedDepartmentCount === 1 ? 'department' : 'departments'}`;

  return (
    <>
      <PageHero
        eyebrow={heroSection?.eyebrow || 'Careers & Practice'}
        title={heroSection?.title || 'Careers at TSL Sustainability'}
        lede={heroSection?.subtitle || openPositionsSummary}
        breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Careers' }]}
        mediaUrl={heroSection?.media_url || `${TSL_STORAGE_PUBLIC_BASE}/academy/training-1.webp`}
        mediaAlt={
          heroSection?.media_alt ||
          'TSL Sustainability professionals collaborating during an executive session in Accra'
        }
        actions={
          heroPrimaryCta ? (
            heroPrimaryCta.url.startsWith('#') ? (
              <a
                href={heroPrimaryCta.url}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#024526] shadow-[var(--shadow-xs)] transition-colors hover:bg-emerald-50"
              >
                {heroPrimaryCta.label}
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </a>
            ) : (
              <ButtonLink
                to={heroPrimaryCta.url}
                external={heroPrimaryCta.external}
                variant="inverse"
                iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
              >
                {heroPrimaryCta.label}
              </ButtonLink>
            )
          ) : undefined
        }
      />

      {/* How TSL Works — Accra Hybrid */}
      {showPracticeSection ? (
        <Section tone="tint" padding="md" border="bottom" container="default">
          <CareersPracticeSection section={practiceSection} />
        </Section>
      ) : null}

      {/* Open Positions Directory Grouped by Department */}
      <Section id="open-positions" tone="plain" padding="md" container="default">
        <div ref={resultsTopRef} className="scroll-mt-24">
          <SectionHeader
            eyebrow="Published Openings"
            title="Open Positions by Department"
            lede="Filter positions by department, employment type, keyword, or sort order. Select any role to review the full specification or submit your application."
            className="mb-6"
          />
        </div>

        {/* Shared Search, Multi-Facet Filters & Sorting Bar */}
        <ListControlsBar
          ariaLabel="Filter and sort open career positions"
          searchValue={query}
          onSearchChange={(val) => updateParams({ q: val || null, page: null })}
          searchPlaceholder="Search ESG analyst, GHG, finance, intern, qualifications…"
          searchLabel="Search open career positions"
          filters={[
            {
              key: 'department',
              label: 'Department',
              value: selectedDept,
              onChange: (val) => updateParams({ department: val === 'all' ? null : val, page: null }),
              options: [
                { value: 'all', label: `All Departments (${formatNumber(careers.length)})` },
                ...departmentCounts.map(([dept, count]) => ({
                  value: dept,
                  label: `${dept} (${formatNumber(count)})`,
                })),
              ],
            },
            {
              key: 'type',
              label: 'Employment Type',
              value: selectedType,
              onChange: (val) => updateParams({ type: val === 'all' ? null : val, page: null }),
              options: [
                { value: 'all', label: 'All Employment Types' },
                ...employmentTypes.map((t) => ({ value: t, label: t })),
              ],
            },
          ]}
          sortValue={sortBy}
          sortLabel="Sort roles"
          sortOptions={CAREER_SORT_OPTIONS}
          onSortChange={(val) =>
            updateParams({ sort: val === 'department' ? null : val, page: null })
          }
          activeChips={activeChips}
          onClearAll={activeChips.length > 0 ? clearAllFilters : undefined}
          summaryText={summaryText}
        />

        {/* Quick Department Filter Pills */}
        {departmentCounts.length > 0 ? (
          <div
            role="group"
            aria-label="Quick filter by department"
            className="mt-4 flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={selectedDept === 'all'}
              onClick={() => updateParams({ department: null, page: null })}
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
                  onClick={() => updateParams({ department: active ? null : dept, page: null })}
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

        {/* Grouped Department Sections on Current Page Slice */}
        <div className="mt-6">
          {loading && careers.length === 0 ? (
            <CardSkeleton count={6} />
          ) : groupedByDepartment.length === 0 ? (
            <EmptyState
              icon={<Briefcase className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
              title="No Positions Matched Your Search"
              description="Clear your active filters or search keyword to view all open positions at TSL Sustainability."
              actionLabel="Show All Open Roles"
              onAction={clearAllFilters}
            />
          ) : (
            <>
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
                        } on this page`}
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
                                  <Briefcase
                                    className="h-4 w-4"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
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

              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalItems={sorted.length}
                pageSize={pageSize}
                pageSizeOptions={[...CAREER_PAGE_SIZE_OPTIONS]}
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
                itemLabel="roles"
                alwaysShowSummary
                className="mt-10"
              />
            </>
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
        onClose={closeRoleDrawer}
        onApply={(role) => {
          closeRoleDrawer();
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
