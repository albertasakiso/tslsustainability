import { useEffect, useId, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import {
  ArrowRight,
  ChevronDown,
  Globe,
  GraduationCap,
  Mail,
  Menu,
  Phone,
  PlayCircle,
  Search,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { getClosedByProps, useModalDialog } from '../../lib/dialog';
import { formatDeliveryMode, normalizePhoneHref } from '../../lib/format';
import { TSL_DEFAULT_LOGO_URL } from '../../lib/mediaDefaults';
import { ServiceIcon } from '../ui';

interface SocialEntry {
  key: string;
  label: string;
  href: string;
}

function getConfiguredSocials(raw: unknown): SocialEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const rec = raw as Record<string, unknown>;
  const labels: Record<string, string> = {
    youtube: 'YouTube',
    linkedin: 'LinkedIn',
    twitter: 'X',
    x: 'X',
    facebook: 'Facebook',
    instagram: 'Instagram',
  };
  const out: SocialEntry[] = [];
  for (const [key, label] of Object.entries(labels)) {
    const val = rec[key];
    if (typeof val === 'string' && /^https?:\/\//i.test(val.trim())) {
      out.push({ key, label, href: val.trim() });
    }
  }
  return out;
}

export function Navbar() {
  const { settings, navItems, services, programs, openSearch } = useCms();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<'services' | 'academy' | null>(null);

  const drawerRef = useRef<HTMLDialogElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const drawerHeadingId = useId();
  const servicesMenuId = useId();
  const academyMenuId = useId();
  const location = useLocation();

  useModalDialog(drawerRef, mobileOpen, () => setMobileOpen(false), { lightDismiss: true });

  // Condense navbar cleanly on scroll
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close menus & mobile drawer on navigation
  useEffect(() => {
    setMobileOpen(false);
    setOpenMenu(null);
  }, [location.pathname, location.search]);

  // Dismiss mega-menu on Escape or outside pointer click
  useEffect(() => {
    if (!openMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    const onPointerDown = (e: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPointerDown);
    };
  }, [openMenu]);

  useEffect(() => {
    const handler = () => openSearch('');
    window.addEventListener('tsl:open-search', handler);
    return () => window.removeEventListener('tsl:open-search', handler);
  }, [openSearch]);

  const socials = getConfiguredSocials(settings.social_links);
  const featuredServices = services.slice(0, 6);
  const featuredPrograms = programs.slice(0, 4);
  const publicNavItems = navItems.filter(
    (item) =>
      !item.path.trim().toLowerCase().startsWith('/admin') &&
      !item.label.trim().toLowerCase().includes('admin portal')
  );

  return (
    <header
      ref={headerRef}
      className={`no-print sticky top-0 z-[var(--z-sticky)] border-b bg-white/97 backdrop-blur-md transition-[box-shadow,border-color] duration-200 ${
        scrolled
          ? 'border-slate-200 shadow-[var(--shadow-sm)]'
          : 'border-slate-200/80 shadow-none'
      }`}
    >
      {/* Institutional Utility Bar */}
      <div
        data-theme="dark"
        className="hidden border-b border-emerald-950/30 bg-[#024526] text-xs text-emerald-50 lg:block"
      >
        <div className="mx-auto flex max-w-[88rem] items-center justify-between gap-4 px-4 py-2 sm:px-6">
          <div className="flex min-w-0 items-center gap-5">
            <span className="inline-flex shrink-0 items-center gap-1.5 font-semibold text-emerald-100">
              <ShieldCheck className="h-3.5 w-3.5 text-amber-300" strokeWidth={1.75} aria-hidden="true" />
              <span translate="no">TSL Academy</span> · ISSB Training Partner
            </span>
            {settings.support_phone ? (
              <a
                href={normalizePhoneHref(settings.support_phone)}
                className="inline-flex shrink-0 items-center gap-1.5 tabular-nums transition-colors hover:text-white"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                {settings.support_phone}
              </a>
            ) : null}
            {settings.primary_email ? (
              <a
                href={`mailto:${settings.primary_email}`}
                className="inline-flex min-w-0 items-center gap-1.5 truncate transition-colors hover:text-white"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{settings.primary_email}</span>
              </a>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-4">
            {socials.map((s) => (
              <a
                key={s.key}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${settings.org_name} on ${s.label}`}
                className="inline-flex items-center gap-1 text-emerald-100 transition-colors hover:text-white"
              >
                {s.key === 'youtube' ? (
                  <PlayCircle className="h-3.5 w-3.5 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                ) : s.key === 'linkedin' ? (
                  <Share2 className="h-3.5 w-3.5 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <Globe className="h-3.5 w-3.5 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                )}
                <span>{s.label}</span>
              </a>
            ))}
            <span aria-hidden="true" className="h-3.5 w-px bg-white/20" />
            <Link
              to="/verify"
              className="font-medium text-emerald-100 transition-colors hover:text-white"
            >
              Verify Certificate
            </Link>
          </div>
        </div>
      </div>

      {/* Main Navigation Bar (Condenses cleanly on scroll without animating layout properties) */}
      <div
        className={`relative mx-auto flex max-w-[88rem] items-center justify-between gap-3 px-4 sm:px-6 xl:gap-4 ${
          scrolled ? 'py-2.5' : 'py-3.5'
        }`}
      >
        <Link
          to="/"
          className="flex shrink-0 items-center gap-2 rounded-lg py-1 whitespace-nowrap transition-opacity hover:opacity-95"
        >
          <img
            src={settings.logo_url || TSL_DEFAULT_LOGO_URL}
            alt={`${settings.org_name} emblem`}
            width={40}
            height={40}
            decoding="async"
            className="h-9 w-9 shrink-0 rounded-full border border-slate-200 bg-white object-cover sm:h-10 sm:w-10"
          />
          <div className="shrink-0">
            <span
              className="block font-display text-[15px] font-bold tracking-tight whitespace-nowrap text-slate-900"
              translate="no"
            >
              {settings.org_name}
            </span>
          </div>
        </Link>

        {/* Desktop Links with CMS-driven Services & Academy Dropdowns in Natural DOM Focus Order */}
        <nav
          aria-label="Primary navigation"
          className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 xl:flex min-[1400px]:gap-1"
        >
          {publicNavItems.map((item) => {
            const isServices = item.path === '/services';
            const isAcademy = item.path === '/academy';

            if ((isServices && featuredServices.length > 0) || (isAcademy && featuredPrograms.length > 0)) {
              const key = isServices ? 'services' : 'academy';
              const menuId = isServices ? servicesMenuId : academyMenuId;
              const isOpen = openMenu === key;
              const isActive = location.pathname.startsWith(item.path);

              return (
                <div key={item.path} className="flex shrink-0 items-center">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={menuId}
                    onClick={() => setOpenMenu((prev) => (prev === key ? null : key))}
                    className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-1.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors min-[1360px]:px-2 min-[1440px]:px-2.5 ${
                      isActive || isOpen
                        ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span>{item.label}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 motion-safe:transition-transform motion-safe:duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen && isServices ? (
                    <div
                      id={servicesMenuId}
                      className="absolute top-full left-1/2 z-[var(--z-dropdown)] mt-1 w-[min(56rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-lg)]"
                    >
                      <div className="grid gap-6 lg:grid-cols-12">
                        <div className="lg:col-span-4">
                          <p className="text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                            Advisory Practices
                          </p>
                          <p className="mt-2 font-display text-lg font-bold text-slate-900">
                            ESG Strategy, IFRS&nbsp;S1 &amp; S2 Reporting, and Assurance Readiness
                          </p>
                          <p className="mt-2 text-sm leading-relaxed text-slate-600">
                            Technical engagements designed for Ghanaian and African enterprises
                            preparing for regulatory disclosures and external assurance.
                          </p>
                          <div className="mt-5 flex flex-wrap gap-2.5">
                            <Link
                              to="/services"
                              onClick={() => setOpenMenu(null)}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#0C6460] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#024526]"
                            >
                              All {services.length} Services
                              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Link>
                            <Link
                              to="/esg"
                              onClick={() => setOpenMenu(null)}
                              className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                            >
                              ICAG Roadmap
                            </Link>
                          </div>
                        </div>

                        <ul role="list" className="grid gap-2.5 sm:grid-cols-2 lg:col-span-8">
                          {featuredServices.map((srv) => (
                            <li key={srv.id}>
                              <Link
                                to={`/services/${srv.slug}`}
                                onClick={() => setOpenMenu(null)}
                                className="group flex min-h-11 items-start gap-3 rounded-xl border border-transparent p-3 transition-colors hover:border-[#0C6460]/20 hover:bg-[#EFFDFC]/70"
                              >
                                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EFFDFC] text-[#0C6460]">
                                  <ServiceIcon name={srv.icon_name || srv.title} className="h-4 w-4" />
                                </span>
                                <div className="min-w-0">
                                  <p className="truncate text-sm font-semibold text-slate-900 group-hover:text-[#0C6460]">
                                    {srv.title}
                                  </p>
                                  {srv.standard_framework ? (
                                    <p className="mt-0.5 truncate text-xs text-slate-600">
                                      {srv.standard_framework}
                                    </p>
                                  ) : null}
                                </div>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : null}

                  {isOpen && isAcademy ? (
                    <div
                      id={academyMenuId}
                      className="absolute top-full left-1/2 z-[var(--z-dropdown)] mt-1 w-[min(56rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-lg)]"
                    >
                      <div className="grid gap-6 lg:grid-cols-12">
                        <div className="lg:col-span-4">
                          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
                            <GraduationCap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            ISSB Training Partner
                          </p>
                          <p className="mt-2 font-display text-lg font-bold text-slate-900" translate="no">
                            TSL Academy Programmes
                          </p>
                          <p className="mt-2 text-sm leading-relaxed text-slate-600">
                            Executive workshops, virtual technical clinics, and in-house corporate
                            cohorts covering IFRS&nbsp;S1, IFRS&nbsp;S2, Scope&nbsp;1 &amp; 2 GHG
                            accounting, and ISSA&nbsp;5000 readiness.
                          </p>
                          <div className="mt-5 flex flex-wrap gap-2.5">
                            <Link
                              to="/academy"
                              onClick={() => setOpenMenu(null)}
                              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-[#0C6460] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#024526]"
                            >
                              Browse Full Catalogue
                              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                            </Link>
                            <Link
                              to="/verify"
                              onClick={() => setOpenMenu(null)}
                              className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50"
                            >
                              Verify Certificate
                            </Link>
                          </div>
                        </div>

                        <ul role="list" className="grid gap-3 sm:grid-cols-2 lg:col-span-8">
                          {featuredPrograms.map((prog) => (
                            <li key={prog.id}>
                              <Link
                                to={`/academy/${prog.slug}`}
                                onClick={() => setOpenMenu(null)}
                                className="group block min-h-11 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3.5 transition-colors hover:border-[#0C6460]/30 hover:bg-[#EFFDFC]/70"
                              >
                                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#0C6460]">
                                  <span>{prog.code || prog.category || 'Programme'}</span>
                                  <span className="text-slate-600">
                                    {formatDeliveryMode(prog.delivery_mode)}
                                  </span>
                                </div>
                                <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-900 group-hover:text-[#0C6460]">
                                  {prog.title}
                                </p>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            }

            return (
              <NavLink
                key={item.path}
                to={item.path}
                end={item.path === '/'}
                className={({ isActive }) =>
                  `inline-flex min-h-11 shrink-0 items-center rounded-lg px-1.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors min-[1360px]:px-2 min-[1440px]:px-2.5 ${
                    isActive
                      ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => openSearch('')}
            aria-label="Search site content"
            title="Search site content (Ctrl+K)"
            className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-[13px] font-medium whitespace-nowrap text-slate-700 transition-colors hover:border-[#0C6460] hover:bg-[#EFFDFC] hover:text-[#0C6460]"
          >
            <Search className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden sm:inline xl:hidden min-[1360px]:inline">Search</span>
            <kbd className="hidden rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] text-slate-600 min-[1480px]:inline">
              Ctrl&nbsp;K
            </kbd>
          </button>

          <Link
            to="/contact?tab=rfp"
            className="hidden min-h-11 shrink-0 items-center rounded-lg bg-[#0C6460] px-3 py-2 text-[13px] font-semibold whitespace-nowrap text-white shadow-[var(--shadow-xs)] transition-colors hover:bg-[#024526] sm:inline-flex min-[1400px]:px-3.5"
          >
            Request Proposal
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 xl:hidden"
          >
            <Menu className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Native <dialog> Accessible Mobile Drawer */}
      <dialog
        ref={drawerRef}
        aria-labelledby={drawerHeadingId}
        className="m-0 ml-auto h-dvh max-h-dvh w-full max-w-sm rounded-none border-l border-slate-200 p-0"
        {...getClosedByProps('any')}
      >
        <div className="flex h-full flex-col bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <h1
              id={drawerHeadingId}
              className="font-display text-base font-bold text-slate-900"
              translate="no"
            >
              {settings.org_name}
            </h1>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100"
            >
              <X className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Mobile navigation" className="flex-1 overflow-y-auto px-4 py-4">
            <ul role="list" className="space-y-1">
              {publicNavItems.map((item) => (
                <li key={item.path}>
                  <NavLink
                    to={item.path}
                    end={item.path === '/'}
                    className={({ isActive }) =>
                      `flex min-h-12 items-center rounded-xl px-4 text-base font-medium transition-colors ${
                        isActive
                          ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                          : 'text-slate-800 hover:bg-slate-100'
                      }`
                    }
                  >
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>

            <div className="mt-6 space-y-2 border-t border-slate-200 pt-5">
              <Link
                to="/contact?tab=rfp"
                className="flex min-h-12 w-full items-center justify-center rounded-xl bg-[#0C6460] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#024526]"
              >
                Request Proposal (RFP)
              </Link>
              <Link
                to="/verify"
                className="flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50"
              >
                Verify Certificate
              </Link>
            </div>
          </nav>
        </div>
      </dialog>
    </header>
  );
}
