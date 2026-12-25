import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { useCms, type NavItemConfig } from '../../context/CmsContext';
import { isExternalCmsHref } from '../../lib/cmsSafety';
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

const MAX_INLINE_DESKTOP_NAV = 8;

function isNavItemActive(item: NavItemConfig, pathname: string): boolean {
  if (item.external || isExternalCmsHref(item.path)) return false;
  if (item.path === '/') return pathname === '/';
  const basePath = item.path.split('?')[0].split('#')[0];
  if (pathname === basePath || pathname.startsWith(`${basePath}/`)) return true;
  if (item.children?.some((c) => !c.external && pathname.startsWith(c.path.split('?')[0]))) {
    return true;
  }
  return false;
}

export function Navbar() {
  const { settings, contactVisibility, navItems, services, programs, openSearch } = useCms();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  const drawerRef = useRef<HTMLDialogElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const menuTriggerRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const lastNavWidthRef = useRef<number>(0);
  const drawerHeadingId = useId();
  const servicesMenuId = useId();
  const academyMenuId = useId();
  const moreMenuId = useId();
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

  // Dismiss mega-menu on Escape (restoring focus to trigger button) or outside pointer click
  useEffect(() => {
    if (!openMenu) return;
    const activeKey = openMenu;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpenMenu(null);
        window.requestAnimationFrame(() => {
          menuTriggerRefs.current[activeKey]?.focus();
        });
      }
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
  const utilityPhone =
    (contactVisibility.show_support_phone && settings.support_phone?.trim()) ||
    (contactVisibility.show_secondary_phone && settings.secondary_phone?.trim()) ||
    (contactVisibility.show_tertiary_phone && settings.tertiary_phone?.trim()) ||
    '';
  const utilityEmail =
    contactVisibility.show_email && settings.primary_email?.trim()
      ? settings.primary_email.trim()
      : '';
  const publicNavItems = useMemo(
    () =>
      navItems.filter(
        (item) =>
          !item.path.trim().toLowerCase().startsWith('/admin') &&
          !item.label.trim().toLowerCase().includes('admin portal')
      ),
    [navItems]
  );

  const maxInlineForList = Math.min(MAX_INLINE_DESKTOP_NAV, publicNavItems.length);
  const [inlineLimit, setInlineLimit] = useState<number>(maxInlineForList);
  const navSignature = useMemo(
    () => publicNavItems.map((i) => `${i.label}|${i.path}`).join('||'),
    [publicNavItems]
  );

  // Reset inline limit whenever CMS nav items change so measurement starts from the 8-item cap
  useEffect(() => {
    setInlineLimit(maxInlineForList);
  }, [navSignature, maxInlineForList]);

  // Dynamic overflow guard: if wide CMS labels still overflow desktop <nav>, move items cleanly into More
  useLayoutEffect(() => {
    const el = navRef.current;
    if (!el || el.clientWidth <= 0) return;
    if (el.scrollWidth > el.clientWidth + 2 && inlineLimit > 1) {
      setInlineLimit((prev) => Math.max(1, prev - 1));
    }
  }, [inlineLimit, navSignature]);

  useEffect(() => {
    const el = navRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? el.clientWidth;
      if (width <= 0) return;
      if (width > lastNavWidthRef.current + 12) {
        // Viewport grew wider — re-measure from maxInlineForList
        setInlineLimit(maxInlineForList);
      } else if (el.scrollWidth > el.clientWidth + 2) {
        setInlineLimit((prev) => Math.max(1, prev - 1));
      }
      lastNavWidthRef.current = width;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [maxInlineForList]);

  const effectiveInlineCount = Math.min(inlineLimit, maxInlineForList);
  const inlineNavItems = publicNavItems.slice(0, effectiveInlineCount);
  const overflowNavItems = publicNavItems.slice(effectiveInlineCount);
  const isOverflowActive = overflowNavItems.some((item) =>
    isNavItemActive(item, location.pathname)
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
            {utilityPhone ? (
              <a
                href={normalizePhoneHref(utilityPhone)}
                className="inline-flex shrink-0 items-center gap-1.5 tabular-nums transition-colors hover:text-white"
              >
                <Phone className="h-3.5 w-3.5 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                {utilityPhone}
              </a>
            ) : null}
            {utilityEmail ? (
              <a
                href={`mailto:${utilityEmail}`}
                className="inline-flex min-w-0 items-center gap-1.5 truncate transition-colors hover:text-white"
              >
                <Mail className="h-3.5 w-3.5 shrink-0 text-emerald-300" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{utilityEmail}</span>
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
              to="/my-pass"
              className="font-medium text-emerald-100 transition-colors hover:text-white"
            >
              My Pass &amp; Receipts
            </Link>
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
          className="flex min-w-0 shrink-0 items-center gap-2 rounded-lg py-1 whitespace-nowrap transition-opacity hover:opacity-95"
        >
          <img
            src={settings.logo_url || TSL_DEFAULT_LOGO_URL}
            alt={`${settings.org_name} emblem`}
            width={40}
            height={40}
            decoding="async"
            className="h-9 w-auto max-w-[9.5rem] shrink-0 rounded-lg border border-slate-200 bg-white object-contain p-0.5 sm:h-10"
          />
          <div className="min-w-0 shrink-0">
            <span
              className="block max-w-[10rem] truncate font-display text-[15px] font-bold tracking-tight whitespace-nowrap text-slate-900 sm:max-w-[13rem]"
              title={settings.org_name}
              translate="no"
            >
              {settings.org_name}
            </span>
          </div>
        </Link>

        {/* Desktop Links with CMS-driven Dropdowns & Automatic More Overflow Protection */}
        <nav
          ref={navRef}
          aria-label="Primary navigation"
          className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 xl:flex min-[1400px]:gap-1"
        >
          {inlineNavItems.map((item, idx) => {
            const itemKey = `${item.path}-${idx}`;
            const isServices = !item.external && item.path === '/services';
            const isAcademy = !item.external && item.path === '/academy';
            const hasCustomChildren = Boolean(item.children && item.children.length > 0);
            const hasRichMega =
              (isServices && featuredServices.length > 0) ||
              (isAcademy && featuredPrograms.length > 0);

            if (hasRichMega) {
              const key = isServices ? 'services' : 'academy';
              const menuId = isServices ? servicesMenuId : academyMenuId;
              const isOpen = openMenu === key;
              const isActive = isNavItemActive(item, location.pathname);

              return (
                <div key={itemKey} className="flex shrink-0 items-center">
                  <button
                    ref={(el) => {
                      menuTriggerRefs.current[key] = el;
                    }}
                    type="button"
                    title={item.label}
                    aria-expanded={isOpen}
                    aria-controls={menuId}
                    onClick={() => setOpenMenu((prev) => (prev === key ? null : key))}
                    className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-1.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors min-[1360px]:px-2 min-[1440px]:px-2.5 ${
                      isActive || isOpen
                        ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="max-w-[9rem] truncate min-[1440px]:max-w-[10.5rem]">
                      {item.label}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 ${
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

            if (hasCustomChildren && item.children) {
              const menuKey = `child:${itemKey}`;
              const childMenuId = `${moreMenuId}-sub-${idx}`;
              const isOpen = openMenu === menuKey;
              const isActive = isNavItemActive(item, location.pathname);

              return (
                <div key={itemKey} className="relative flex shrink-0 items-center">
                  <button
                    ref={(el) => {
                      menuTriggerRefs.current[menuKey] = el;
                    }}
                    type="button"
                    title={item.label}
                    aria-expanded={isOpen}
                    aria-controls={childMenuId}
                    onClick={() => setOpenMenu((prev) => (prev === menuKey ? null : menuKey))}
                    className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-1.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors min-[1360px]:px-2 min-[1440px]:px-2.5 ${
                      isActive || isOpen
                        ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                        : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className="max-w-[9rem] truncate min-[1440px]:max-w-[10.5rem]">
                      {item.label}
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </button>

                  {isOpen ? (
                    <div
                      id={childMenuId}
                      className="absolute top-full left-0 z-[var(--z-dropdown)] mt-1 w-60 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-[var(--shadow-lg)]"
                    >
                      <ul role="list" className="space-y-0.5">
                        <li>
                          {item.external || isExternalCmsHref(item.path) ? (
                            <a
                              href={item.path}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() => setOpenMenu(null)}
                              className="flex min-h-11 items-center rounded-xl px-3 py-2 text-xs font-semibold text-[#0C6460] transition-colors hover:bg-[#EFFDFC]"
                            >
                              <span className="min-w-0 break-words">{item.label} Overview</span>
                            </a>
                          ) : (
                            <Link
                              to={item.path}
                              onClick={() => setOpenMenu(null)}
                              className="flex min-h-11 items-center rounded-xl px-3 py-2 text-xs font-semibold text-[#0C6460] transition-colors hover:bg-[#EFFDFC]"
                            >
                              <span className="min-w-0 break-words">{item.label} Overview</span>
                            </Link>
                          )}
                        </li>
                        {item.children.map((child, cIdx) => (
                          <li key={`${child.path}-${cIdx}`}>
                            {child.external || isExternalCmsHref(child.path) ? (
                              <a
                                href={child.path}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => setOpenMenu(null)}
                                className="flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                              >
                                <span className="min-w-0 break-words">{child.label}</span>
                              </a>
                            ) : (
                              <NavLink
                                to={child.path}
                                onClick={() => setOpenMenu(null)}
                                className={({ isActive: childActive }) =>
                                  `flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                                    childActive
                                      ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                                  }`
                                }
                              >
                                <span className="min-w-0 break-words">{child.label}</span>
                              </NavLink>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              );
            }

            if (item.external || isExternalCmsHref(item.path)) {
              return (
                <a
                  key={itemKey}
                  href={item.path}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={item.label}
                  className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-1.5 py-2 text-[13px] font-medium whitespace-nowrap text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 min-[1360px]:px-2 min-[1440px]:px-2.5"
                >
                  <span className="max-w-[9rem] truncate min-[1440px]:max-w-[10.5rem]">
                    {item.label}
                  </span>
                </a>
              );
            }

            return (
              <NavLink
                key={itemKey}
                to={item.path}
                end={item.path === '/'}
                title={item.label}
                className={({ isActive }) =>
                  `inline-flex min-h-11 shrink-0 items-center rounded-lg px-1.5 py-2 text-[13px] font-medium whitespace-nowrap transition-colors min-[1360px]:px-2 min-[1440px]:px-2.5 ${
                    isActive
                      ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`
                }
              >
                <span className="max-w-[9rem] truncate min-[1440px]:max-w-[10.5rem]">
                  {item.label}
                </span>
              </NavLink>
            );
          })}

          {/* Automatic Overflow Menu when CMS defines >8 links or extra-long labels */}
          {overflowNavItems.length > 0 ? (
            <div className="relative flex shrink-0 items-center">
              <button
                ref={(el) => {
                  menuTriggerRefs.current.more = el;
                }}
                type="button"
                aria-expanded={openMenu === 'more'}
                aria-controls={moreMenuId}
                onClick={() => setOpenMenu((prev) => (prev === 'more' ? null : 'more'))}
                className={`inline-flex min-h-11 items-center gap-1 rounded-lg px-2 py-2 text-[13px] font-medium whitespace-nowrap transition-colors min-[1440px]:px-2.5 ${
                  openMenu === 'more' || isOverflowActive
                    ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>More</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 motion-safe:transition-transform motion-safe:duration-200 ${
                    openMenu === 'more' ? 'rotate-180' : ''
                  }`}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>

              {openMenu === 'more' ? (
                <div
                  id={moreMenuId}
                  className="absolute top-full right-0 z-[var(--z-dropdown)] mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-2 shadow-[var(--shadow-lg)]"
                >
                  <ul role="list" className="space-y-0.5">
                    {overflowNavItems.map((item, idx) => (
                      <li key={`more-${item.path}-${idx}`}>
                        {item.external || isExternalCmsHref(item.path) ? (
                          <a
                            href={item.path}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => setOpenMenu(null)}
                            className="flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900"
                          >
                            <span className="min-w-0 break-words">{item.label}</span>
                          </a>
                        ) : (
                          <NavLink
                            to={item.path}
                            end={item.path === '/'}
                            onClick={() => setOpenMenu(null)}
                            className={({ isActive }) =>
                              `flex min-h-11 items-center rounded-xl px-3 py-2 text-sm font-medium transition-colors ${
                                isActive
                                  ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                                  : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                              }`
                            }
                          >
                            <span className="min-w-0 break-words">{item.label}</span>
                          </NavLink>
                        )}
                        {item.children && item.children.length > 0 ? (
                          <ul role="list" className="ml-3 space-y-0.5 border-l border-slate-200 pl-2">
                            {item.children.map((child, cIdx) => (
                              <li key={`more-child-${child.path}-${cIdx}`}>
                                {child.external || isExternalCmsHref(child.path) ? (
                                  <a
                                    href={child.path}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => setOpenMenu(null)}
                                    className="flex min-h-10 items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                                  >
                                    <span className="min-w-0 break-words">{child.label}</span>
                                  </a>
                                ) : (
                                  <Link
                                    to={child.path}
                                    onClick={() => setOpenMenu(null)}
                                    className="flex min-h-10 items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                                  >
                                    <span className="min-w-0 break-words">{child.label}</span>
                                  </Link>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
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
            <h2
              id={drawerHeadingId}
              className="font-display text-base font-bold text-slate-900"
              translate="no"
            >
              {settings.org_name}
            </h2>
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
              {publicNavItems.map((item, idx) => (
                <li key={`mob-${item.path}-${idx}`}>
                  {item.external || isExternalCmsHref(item.path) ? (
                    <a
                      href={item.path}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex min-h-12 items-center rounded-xl px-4 py-2 text-base font-medium text-slate-800 transition-colors hover:bg-slate-100"
                    >
                      <span className="min-w-0 break-words">{item.label}</span>
                    </a>
                  ) : (
                    <NavLink
                      to={item.path}
                      end={item.path === '/'}
                      className={({ isActive }) =>
                        `flex min-h-12 items-center rounded-xl px-4 py-2 text-base font-medium transition-colors ${
                          isActive
                            ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                            : 'text-slate-800 hover:bg-slate-100'
                        }`
                      }
                    >
                      <span className="min-w-0 break-words">{item.label}</span>
                    </NavLink>
                  )}
                  {item.children && item.children.length > 0 ? (
                    <ul role="list" className="mt-1 ml-4 space-y-0.5 border-l border-slate-200 pl-3">
                      {item.children.map((child, cIdx) => (
                        <li key={`mob-child-${child.path}-${cIdx}`}>
                          {child.external || isExternalCmsHref(child.path) ? (
                            <a
                              href={child.path}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex min-h-11 items-center rounded-lg px-3 py-1.5 text-sm text-slate-700 transition-colors hover:bg-slate-100"
                            >
                              <span className="min-w-0 break-words">{child.label}</span>
                            </a>
                          ) : (
                            <NavLink
                              to={child.path}
                              className={({ isActive }) =>
                                `flex min-h-11 items-center rounded-lg px-3 py-1.5 text-sm transition-colors ${
                                  isActive
                                    ? 'bg-[#EFFDFC] font-semibold text-[#0C6460]'
                                    : 'text-slate-700 hover:bg-slate-100'
                                }`
                              }
                            >
                              <span className="min-w-0 break-words">{child.label}</span>
                            </NavLink>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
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
                to="/my-pass"
                className="flex min-h-12 w-full items-center justify-center rounded-xl border border-[#0C6460]/30 bg-[#EFFDFC] px-4 py-3 text-sm font-semibold text-[#024526] transition-colors hover:bg-[#0C6460] hover:text-white"
              >
                My Pass &amp; Receipts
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
