import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { MediaFrame } from './DataDisplay';

export interface ContainerProps {
  children: React.ReactNode;
  size?: 'narrow' | 'default' | 'wide';
  className?: string;
}

const CONTAINER_SIZES: Record<NonNullable<ContainerProps['size']>, string> = {
  narrow: 'max-w-3xl',
  default: 'max-w-7xl',
  wide: 'max-w-[90rem]',
};

export function Container({ children, size = 'default', className = '' }: ContainerProps) {
  return (
    <div
      className={`mx-auto w-full px-4 sm:px-6 lg:px-8 ${CONTAINER_SIZES[size]} ${className}`}
    >
      {children}
    </div>
  );
}

export type SectionTone = 'plain' | 'tint' | 'ink' | 'teal' | 'forest';

export interface SectionProps extends React.HTMLAttributes<HTMLElement> {
  children: React.ReactNode;
  tone?: SectionTone;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  border?: 'none' | 'top' | 'bottom' | 'both';
  container?: 'narrow' | 'default' | 'wide' | 'none';
  containerClassName?: string;
}

const SECTION_TONES: Record<SectionTone, string> = {
  plain: 'bg-[var(--surface-page)] text-slate-900',
  tint: 'bg-[#EFFDFC]/70 text-slate-900',
  ink: 'bg-[#0F172A] text-white',
  teal: 'bg-[#0C6460] text-white',
  forest: 'bg-[#024526] text-white',
};

const SECTION_PADDINGS: Record<NonNullable<SectionProps['padding']>, string> = {
  none: '',
  sm: 'py-[var(--section-py-sm)]',
  md: 'py-[var(--section-py-md)]',
  lg: 'py-[var(--section-py-lg)]',
};

const SECTION_BORDERS: Record<NonNullable<SectionProps['border']>, string> = {
  none: '',
  top: 'border-t border-slate-200/90',
  bottom: 'border-b border-slate-200/90',
  both: 'border-y border-slate-200/90',
};

export function Section({
  children,
  tone = 'plain',
  padding = 'md',
  border = 'none',
  container = 'none',
  containerClassName = '',
  className = '',
  ...rest
}: SectionProps) {
  const isDark = tone === 'ink' || tone === 'teal' || tone === 'forest';
  return (
    <section
      data-theme={isDark ? 'dark' : 'light'}
      className={`${SECTION_TONES[tone]} ${SECTION_PADDINGS[padding]} ${SECTION_BORDERS[border]} ${className}`}
      {...rest}
    >
      {container === 'none' ? (
        children
      ) : (
        <Container size={container} className={containerClassName}>
          {children}
        </Container>
      )}
    </section>
  );
}

export interface SectionHeaderProps {
  eyebrow?: string | null;
  title: string;
  lede?: string | null;
  /** Backwards-compatible alias for `lede`. */
  subtitle?: string | null;
  align?: 'left' | 'center';
  tone?: 'light' | 'dark';
  action?: React.ReactNode;
  headingId?: string;
  className?: string;
}

export function SectionHeader({
  eyebrow,
  title,
  lede,
  subtitle,
  align = 'left',
  tone = 'light',
  action,
  headingId,
  className = '',
}: SectionHeaderProps) {
  const text = lede ?? subtitle;
  const isDark = tone === 'dark';

  return (
    <div
      className={`${
        align === 'center'
          ? 'mx-auto max-w-3xl text-center'
          : 'flex flex-col justify-between gap-4 sm:flex-row sm:items-end'
      } ${className}`}
    >
      <div className={align === 'center' ? '' : 'max-w-2xl min-w-0'}>
        {eyebrow ? (
          <p
            className={`text-xs font-semibold tracking-[0.14em] uppercase ${
              isDark ? 'text-emerald-200' : 'text-[#0C6460]'
            }`}
          >
            {eyebrow}
          </p>
        ) : null}
        <h2
          id={headingId}
          className={`mt-2 text-2xl font-bold tracking-tight sm:text-3xl ${
            isDark ? 'text-white' : 'text-slate-900'
          }`}
        >
          {title}
        </h2>
        {text ? (
          <p
            className={`mt-3 text-base leading-relaxed ${
              isDark ? 'text-emerald-100/90' : 'text-slate-600'
            }`}
          >
            {text}
          </p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** Backwards-compatible alias for `SectionHeader`. */
export const SectionHeading = SectionHeader;

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  tone?: 'light' | 'dark';
  className?: string;
}

export function Breadcrumbs({ items, tone = 'dark', className = '' }: BreadcrumbsProps) {
  if (!items || items.length === 0) return null;
  const isDark = tone === 'dark';

  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-sm">
        {items.map((crumb, idx) => (
          <li key={`${crumb.label}-${idx}`} className="flex items-center gap-1.5 min-w-0">
            {idx > 0 ? (
              <ChevronRight
                className={`h-3.5 w-3.5 shrink-0 ${
                  isDark ? 'text-emerald-300/65' : 'text-slate-400'
                }`}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            ) : null}
            {crumb.to ? (
              <Link
                to={crumb.to}
                className={`underline-offset-4 transition-colors hover:underline ${
                  isDark
                    ? 'text-emerald-100/90 hover:text-white'
                    : 'text-slate-600 hover:text-[#0C6460]'
                }`}
              >
                {crumb.label}
              </Link>
            ) : (
              <span
                aria-current="page"
                className={`truncate font-medium ${isDark ? 'text-white' : 'text-slate-900'}`}
              >
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export interface PageHeroProps {
  eyebrow?: string | null;
  title: string;
  lede?: string | null;
  /** Backwards-compatible alias for `lede`. */
  subtitle?: string | null;
  breadcrumbs?: BreadcrumbItem[];
  actions?: React.ReactNode;
  mediaUrl?: string | null;
  mediaAlt?: string | null;
  mediaKind?: 'photo' | 'poster';
  aside?: React.ReactNode;
  compact?: boolean;
}

export function PageHero({
  eyebrow,
  title,
  lede,
  subtitle,
  breadcrumbs,
  actions,
  mediaUrl,
  mediaAlt,
  mediaKind = 'photo',
  aside,
  compact = false,
}: PageHeroProps) {
  const leadText = lede ?? subtitle;
  const showInlineMedia = Boolean(mediaUrl && mediaKind === 'poster');

  return (
    <section
      data-theme="dark"
      className="relative overflow-hidden border-b border-emerald-950/20 bg-[#024526] text-white"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(12,100,96,0.62),transparent_58%),radial-gradient(ellipse_at_bottom_left,rgba(180,83,9,0.14),transparent_52%)]"
      />
      {mediaUrl && !showInlineMedia ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-18">
          <img
            src={mediaUrl}
            alt=""
            width={1600}
            height={720}
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#022c22] via-[#024526]/92 to-[#024526]/78" />
        </div>
      ) : null}

      <Container className={`relative ${compact ? 'py-10 sm:py-14' : 'py-14 sm:py-20'}`}>
        {breadcrumbs && breadcrumbs.length > 0 ? (
          <Breadcrumbs items={breadcrumbs} tone="dark" className="mb-6" />
        ) : null}

        <div
          className={
            aside || showInlineMedia
              ? 'grid items-center gap-8 lg:grid-cols-12 lg:gap-12'
              : 'max-w-3xl'
          }
        >
          <div className={aside || showInlineMedia ? 'min-w-0 lg:col-span-7' : 'min-w-0'}>
            {eyebrow ? (
              <p className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-[#0C6460]/65 px-3.5 py-1 text-xs font-semibold tracking-[0.12em] text-emerald-50 uppercase">
                {eyebrow}
              </p>
            ) : null}

            <h1
              id="main-content"
              tabIndex={-1}
              className="text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-[2.75rem]"
            >
              {title}
            </h1>

            {leadText ? (
              <p className="mt-5 text-base leading-relaxed text-emerald-50/92 sm:text-lg">
                {leadText}
              </p>
            ) : null}

            {actions ? (
              <div className="mt-8 flex flex-wrap items-center gap-3">{actions}</div>
            ) : null}
          </div>

          {aside ? (
            <div className="min-w-0 lg:col-span-5">{aside}</div>
          ) : showInlineMedia && mediaUrl ? (
            <div className="min-w-0 lg:col-span-5">
              <MediaFrame
                src={mediaUrl}
                alt={mediaAlt || title}
                kind="poster"
                ratio="4/3"
                priority
                className="border-white/20 bg-white/95"
              />
            </div>
          ) : null}
        </div>
      </Container>
    </section>
  );
}

export interface StatProps {
  label: string;
  value: string;
  note?: string | null;
  tone?: 'light' | 'dark';
  className?: string;
}

/** Institutional fact / verified metric block. Never populate with invented numbers. */
export function Stat({ label, value, note, tone = 'light', className = '' }: StatProps) {
  const isDark = tone === 'dark';
  return (
    <div
      className={`rounded-xl border p-4 ${
        isDark
          ? 'border-white/15 bg-white/5 text-white'
          : 'border-slate-200 bg-white text-slate-900 shadow-[var(--shadow-xs)]'
      } ${className}`}
    >
      <p
        className={`text-[11px] font-semibold tracking-[0.12em] uppercase ${
          isDark ? 'text-emerald-200' : 'text-[#0C6460]'
        }`}
      >
        {label}
      </p>
      <p
        className={`mt-1.5 font-display text-lg font-bold tracking-tight tabular-nums sm:text-xl ${
          isDark ? 'text-white' : 'text-slate-900'
        }`}
      >
        {value}
      </p>
      {note ? (
        <p className={`mt-1 text-xs ${isDark ? 'text-emerald-100/80' : 'text-slate-600'}`}>
          {note}
        </p>
      ) : null}
    </div>
  );
}

export function Prose({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={`tsl-prose ${className}`}>{children}</div>;
}

export interface CtaBandProps {
  eyebrow?: string | null;
  title: string;
  lede?: string | null;
  primaryAction: React.ReactNode;
  secondaryAction?: React.ReactNode;
  tone?: 'teal' | 'forest' | 'tint';
  className?: string;
}

export function CtaBand({
  eyebrow,
  title,
  lede,
  primaryAction,
  secondaryAction,
  tone = 'forest',
  className = '',
}: CtaBandProps) {
  const isDark = tone === 'teal' || tone === 'forest';
  const surface =
    tone === 'teal'
      ? 'bg-[#0C6460] text-white border-[#094f4c]'
      : tone === 'forest'
        ? 'bg-[#024526] text-white border-emerald-950/30'
        : 'bg-[#EFFDFC] text-slate-900 border-[#0C6460]/25';

  return (
    <div
      data-theme={isDark ? 'dark' : 'light'}
      className={`rounded-2xl border p-6 shadow-[var(--shadow-sm)] sm:p-8 lg:p-10 ${surface} ${className}`}
    >
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
        <div className="max-w-2xl min-w-0">
          {eyebrow ? (
            <p
              className={`text-xs font-semibold tracking-[0.14em] uppercase ${
                isDark ? 'text-amber-200' : 'text-[#0C6460]'
              }`}
            >
              {eyebrow}
            </p>
          ) : null}
          <h2
            className={`mt-2 text-2xl font-bold tracking-tight sm:text-3xl ${
              isDark ? 'text-white' : 'text-slate-900'
            }`}
          >
            {title}
          </h2>
          {lede ? (
            <p
              className={`mt-3 text-sm leading-relaxed sm:text-base ${
                isDark ? 'text-emerald-100/90' : 'text-slate-600'
              }`}
            >
              {lede}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {primaryAction}
          {secondaryAction}
        </div>
      </div>
    </div>
  );
}
