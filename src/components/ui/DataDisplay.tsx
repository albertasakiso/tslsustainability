import React from 'react';
import { Link, type LinkProps } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Compass,
  FileCheck2,
  Globe2,
  GraduationCap,
  Landmark,
  Leaf,
  Loader2,
  Scale,
  ShieldCheck,
  Sparkles,
  Sprout,
  Users,
  Zap,
} from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'link' | 'amber' | 'inverse';
export type ButtonSize = 'sm' | 'md' | 'lg';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    'bg-[#0C6460] text-white border border-transparent shadow-[var(--shadow-xs)] hover:bg-[#024526]',
  secondary:
    'bg-white text-slate-900 border border-slate-300 shadow-[var(--shadow-xs)] hover:border-[#0C6460] hover:bg-[#EFFDFC]/70 hover:text-[#024526]',
  ghost:
    'bg-transparent text-slate-700 border border-transparent hover:bg-slate-100 hover:text-slate-900',
  link: 'bg-transparent text-[#0C6460] border border-transparent px-0 py-0 min-h-0 underline-offset-4 hover:text-[#024526] hover:underline',
  amber:
    'bg-[#B45309] text-white border border-transparent shadow-[var(--shadow-xs)] hover:bg-[#92400E]',
  inverse:
    'bg-white text-[#024526] border border-transparent shadow-[var(--shadow-xs)] hover:bg-emerald-50',
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-11 px-3.5 py-2 text-xs rounded-lg gap-1.5',
  md: 'min-h-11 px-5 py-2.5 text-sm rounded-xl gap-2',
  lg: 'min-h-12 px-6 py-3 text-sm rounded-xl gap-2',
};

const BUTTON_BASE =
  'inline-flex max-w-full items-center justify-center text-center font-semibold transition-colors whitespace-normal sm:whitespace-nowrap break-words disabled:cursor-not-allowed disabled:opacity-60';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  loading?: boolean;
  loadingText?: string;
}

export function Button({
  variant = 'primary',
  size = 'md',
  iconLeft,
  iconRight,
  loading = false,
  loadingText,
  type = 'button',
  children,
  className = '',
  disabled,
  ...rest
}: ButtonProps) {
  const sizeCls = variant === 'link' ? 'text-sm gap-1.5' : BUTTON_SIZES[size];
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${BUTTON_BASE} ${sizeCls} ${BUTTON_VARIANTS[variant]} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 motion-safe:animate-spin" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        iconLeft
      )}
      <span>{loading && loadingText ? loadingText : children}</span>
      {!loading ? iconRight : null}
    </button>
  );
}

export interface ButtonLinkProps extends Omit<LinkProps, 'className'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  className?: string;
  external?: boolean;
}

export function ButtonLink({
  variant = 'primary',
  size = 'md',
  iconLeft,
  iconRight,
  className = '',
  external = false,
  to,
  children,
  ...rest
}: ButtonLinkProps) {
  const sizeCls = variant === 'link' ? 'text-sm gap-1.5' : BUTTON_SIZES[size];
  const classes = `${BUTTON_BASE} ${sizeCls} ${BUTTON_VARIANTS[variant]} ${className}`;

  if (external || (typeof to === 'string' && /^(https?:|mailto:|tel:)/.test(to))) {
    const href = typeof to === 'string' ? to : '#';
    const isHttp = href.startsWith('http');
    const {
      replace: _r,
      state: _s,
      preventScrollReset: _p,
      relative: _rel,
      reloadDocument: _rd,
      viewTransition: _vt,
      discover: _d,
      ...anchorProps
    } = rest;
    return (
      <a
        href={href}
        target={isHttp ? '_blank' : undefined}
        rel={isHttp ? 'noopener noreferrer' : undefined}
        className={classes}
        {...anchorProps}
      >
        {iconLeft}
        <span>{children}</span>
        {iconRight}
      </a>
    );
  }

  return (
    <Link to={to} className={classes} {...rest}>
      {iconLeft}
      <span>{children}</span>
      {iconRight}
    </Link>
  );
}

export type BadgeTone = 'emerald' | 'teal' | 'amber' | 'slate' | 'rose' | 'inverse';

const BADGE_STYLES: Record<BadgeTone, string> = {
  emerald: 'border-emerald-200 bg-emerald-50 text-[#024526]',
  teal: 'border-[#0C6460]/25 bg-[#EFFDFC] text-[#0C6460]',
  amber: 'border-amber-300 bg-amber-50 text-[#92400E]',
  slate: 'border-slate-200 bg-slate-100 text-slate-700',
  rose: 'border-rose-200 bg-rose-50 text-rose-800',
  inverse: 'border-white/25 bg-white/10 text-emerald-50',
};

export interface BadgeProps {
  label?: string;
  children?: React.ReactNode;
  tone?: BadgeTone;
  size?: 'sm' | 'md';
  className?: string;
}

export function Badge({
  label,
  children,
  tone = 'emerald',
  size = 'sm',
  className = '',
}: BadgeProps) {
  const sizeCls = size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-xs';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${sizeCls} ${BADGE_STYLES[tone]} ${className}`}
    >
      {label ?? children}
    </span>
  );
}

/** Alias for `Badge` when representing taxonomy/framework tags. */
export const Tag = Badge;

/** Backwards-compatible alias for `Badge`. */
export function StatusBadge({
  label,
  tone = 'emerald',
  className = '',
}: {
  label: string;
  tone?: BadgeTone;
  className?: string;
}) {
  return <Badge label={label} tone={tone} className={className} />;
}

export interface IconBadgeProps {
  icon: React.ReactNode;
  tone?: 'teal' | 'forest' | 'amber' | 'slate' | 'inverse';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const ICON_BADGE_TONES: Record<NonNullable<IconBadgeProps['tone']>, string> = {
  teal: 'bg-[#EFFDFC] text-[#0C6460] border-[#0C6460]/20',
  forest: 'bg-emerald-50 text-[#024526] border-emerald-200',
  amber: 'bg-amber-50 text-[#B45309] border-amber-200',
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  inverse: 'bg-white/12 text-amber-200 border-white/20',
};

const ICON_BADGE_SIZES: Record<NonNullable<IconBadgeProps['size']>, string> = {
  sm: 'h-9 w-9 rounded-lg',
  md: 'h-11 w-11 rounded-xl',
  lg: 'h-13 w-13 rounded-2xl',
};

export function IconBadge({
  icon,
  tone = 'teal',
  size = 'md',
  className = '',
}: IconBadgeProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center border ${ICON_BADGE_SIZES[size]} ${ICON_BADGE_TONES[tone]} ${className}`}
    >
      {icon}
    </span>
  );
}

export function ServiceIcon({
  name,
  className = 'h-5 w-5',
}: {
  name?: string | null;
  className?: string;
}) {
  const key = (name ?? '').toLowerCase();
  const props = { className, strokeWidth: 1.75, 'aria-hidden': true as const };
  if (key.includes('zap') || key.includes('electric') || key.includes('power') || key.includes('energy')) {
    return <Zap {...props} />;
  }
  if (key.includes('sprout') || key.includes('agri') || key.includes('farm') || key.includes('food')) {
    return <Sprout {...props} />;
  }
  if (
    key.includes('scale') ||
    key.includes('ethic') ||
    key.includes('compli') ||
    key.includes('integrit') ||
    key.includes('gov')
  ) {
    return <Scale {...props} />;
  }
  if (key.includes('shield') || key.includes('assur') || key.includes('audit')) {
    return <ShieldCheck {...props} />;
  }
  if (key.includes('file') || key.includes('report') || key.includes('ifrs')) {
    return <FileCheck2 {...props} />;
  }
  if (
    key.includes('leaf') ||
    key.includes('ghg') ||
    key.includes('climate') ||
    key.includes('env') ||
    key.includes('cloud')
  ) {
    return <Leaf {...props} />;
  }
  if (key.includes('grad') || key.includes('train') || key.includes('academy')) {
    return <GraduationCap {...props} />;
  }
  if (key.includes('user') || key.includes('stake') || key.includes('social') || key.includes('communit')) {
    return <Users {...props} />;
  }
  if (key.includes('chart') || key.includes('metric') || key.includes('data')) {
    return <BarChart3 {...props} />;
  }
  if (key.includes('land') || key.includes('bank') || key.includes('fin') || key.includes('impact')) {
    return <Landmark {...props} />;
  }
  if (key.includes('globe') || key.includes('supply') || key.includes('chain')) {
    return <Globe2 {...props} />;
  }
  if (key.includes('book') || key.includes('memo')) {
    return <BookOpen {...props} />;
  }
  if (key.includes('award') || key.includes('cert')) {
    return <Award {...props} />;
  }
  if (key.includes('build') || key.includes('corp')) {
    return <Building2 {...props} />;
  }
  if (key.includes('spark')) {
    return <Sparkles {...props} />;
  }
  return <Compass {...props} />;
}

export interface CardProps {
  children?: React.ReactNode;
  media?: React.ReactNode;
  header?: React.ReactNode;
  footer?: React.ReactNode;
  tone?: 'plain' | 'tint' | 'subtle';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  hoverable?: boolean;
  as?: 'article' | 'div';
  className?: string;
}

const CARD_TONES: Record<NonNullable<CardProps['tone']>, string> = {
  plain: 'border-slate-200 bg-white',
  tint: 'border-[#0C6460]/25 bg-[#EFFDFC]/75',
  subtle: 'border-slate-200 bg-slate-50/80',
};

const CARD_PADDINGS: Record<NonNullable<CardProps['padding']>, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-6 sm:p-8',
};

export function Card({
  children,
  media,
  header,
  footer,
  tone = 'plain',
  padding = 'md',
  hoverable = false,
  as = 'article',
  className = '',
}: CardProps) {
  const TagName = as;
  const hoverCls = hoverable
    ? 'transition-[transform,box-shadow,border-color] duration-200 motion-safe:hover:-translate-y-0.5 hover:border-[#0C6460]/40 hover:shadow-[var(--shadow-md)]'
    : '';

  return (
    <TagName
      className={`flex min-w-0 flex-col overflow-hidden rounded-2xl border shadow-[var(--shadow-xs)] ${CARD_TONES[tone]} ${hoverCls} ${className}`}
    >
      {media ? <div className="shrink-0">{media}</div> : null}
      <div
        className={`flex min-w-0 flex-1 flex-col break-words [overflow-wrap:anywhere] ${CARD_PADDINGS[padding]}`}
      >
        {header ? <div className="mb-3 min-w-0">{header}</div> : null}
        {children}
        {footer ? (
          <div className="mt-auto min-w-0 border-t border-slate-100 pt-4">{footer}</div>
        ) : null}
      </div>
    </TagName>
  );
}

export interface MediaFrameProps {
  src: string;
  alt: string;
  kind?: 'photo' | 'poster' | 'portrait';
  ratio?: '16/9' | '16/10' | '3/2' | '4/3' | '4/5' | 'auto';
  priority?: boolean;
  width?: number;
  height?: number;
  caption?: string | null;
  className?: string;
  imgClassName?: string;
}

const RATIO_CLASSES: Record<NonNullable<MediaFrameProps['ratio']>, string> = {
  '16/9': 'aspect-[16/9]',
  '16/10': 'aspect-[16/10]',
  '3/2': 'aspect-[3/2]',
  '4/3': 'aspect-[4/3]',
  '4/5': 'aspect-[4/5]',
  auto: '',
};

const POSTER_URL_PATTERN = /(banner|flyer|roundtable|6b02e3aa6d99f)/i;

export function MediaFrame({
  src,
  alt,
  kind,
  ratio = '16/9',
  priority = false,
  width = 800,
  height = 500,
  caption,
  className = '',
  imgClassName = '',
}: MediaFrameProps) {
  const resolvedKind = kind ?? (POSTER_URL_PATTERN.test(src) ? 'poster' : 'photo');
  const fitClass =
    resolvedKind === 'poster'
      ? 'object-contain p-2'
      : resolvedKind === 'portrait'
        ? 'object-cover object-top'
        : 'object-cover';

  const frame = (
    <div
      className={`overflow-hidden rounded-2xl border border-slate-200 ${
        resolvedKind === 'poster' ? 'bg-slate-900/5' : 'bg-slate-100'
      } ${RATIO_CLASSES[ratio]} ${className}`}
    >
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? undefined : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className={`h-full w-full ${fitClass} ${imgClassName}`}
      />
    </div>
  );

  if (!caption) return frame;

  return (
    <figure className="space-y-2">
      {frame}
      <figcaption className="text-xs leading-relaxed text-slate-600">{caption}</figcaption>
    </figure>
  );
}

export interface SkeletonProps {
  variant?: 'card' | 'line' | 'media' | 'list';
  count?: number;
  className?: string;
}

export function Skeleton({ variant = 'line', count = 1, className = '' }: SkeletonProps) {
  if (variant === 'card') {
    return <CardSkeleton count={count} />;
  }
  if (variant === 'media') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading media…"
        className={`aspect-[16/9] w-full rounded-2xl bg-slate-200/80 motion-safe:animate-pulse ${className}`}
      />
    );
  }
  if (variant === 'list') {
    return (
      <div
        role="status"
        className={`space-y-3 ${className}`}
        aria-busy="true"
        aria-label="Loading list…"
      >
        {Array.from({ length: count }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="w-2/3 space-y-2">
              <div className="h-4 w-3/4 rounded bg-slate-200 motion-safe:animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
            <div className="h-9 w-24 rounded-lg bg-slate-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div
      role="status"
      className={`space-y-2.5 ${className}`}
      aria-busy="true"
      aria-label="Loading content…"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="h-4 w-full rounded bg-slate-200/80 motion-safe:animate-pulse"
        />
      ))}
    </div>
  );
}

export function CardSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      role="status"
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
      aria-busy="true"
      aria-label="Loading content…"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[var(--shadow-xs)]"
        >
          <div className="h-44 w-full rounded-xl bg-slate-100 motion-safe:animate-pulse" />
          <div className="mt-5 h-4 w-24 rounded bg-slate-100 motion-safe:animate-pulse" />
          <div className="mt-3 h-6 w-3/4 rounded bg-slate-200 motion-safe:animate-pulse" />
          <div className="mt-3 h-4 w-full rounded bg-slate-100 motion-safe:animate-pulse" />
          <div className="mt-2 h-4 w-5/6 rounded bg-slate-100 motion-safe:animate-pulse" />
        </div>
      ))}
    </div>
  );
}

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  headingAs?: 'h2' | 'h3';
  actionLabel?: string;
  actionTo?: string;
  onAction?: () => void;
  secondaryAction?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  headingAs = 'h3',
  actionLabel,
  actionTo,
  onAction,
  secondaryAction,
  className = '',
}: EmptyStateProps) {
  const HeadingTag = headingAs;
  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-[var(--shadow-xs)] ${className}`}
    >
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EFFDFC] text-[#0C6460]">
        {icon ?? <CheckCircle2 className="h-6 w-6" strokeWidth={1.75} aria-hidden="true" />}
      </div>
      <HeadingTag className="mt-4 text-lg font-bold text-slate-900">{title}</HeadingTag>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">{description}</p>
      {(actionLabel || secondaryAction) ? (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && actionTo ? (
            <ButtonLink
              to={actionTo}
              variant="primary"
              iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              {actionLabel}
            </ButtonLink>
          ) : null}
          {actionLabel && onAction ? (
            <Button onClick={onAction} variant="primary">
              {actionLabel}
            </Button>
          ) : null}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
