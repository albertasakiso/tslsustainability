import {
  Clock,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  PlayCircle,
  Share2,
} from 'lucide-react';
import { normalizePhoneHref } from '../../../lib/format';
import { Badge } from '../../ui';
import type { ConfiguredSocialLink } from './engageUtils';

interface ContactOfficeCardProps {
  orgName: string;
  introBody: string;
  address: string;
  supportPhone: string;
  secondaryPhone?: string | null;
  primaryEmail: string;
  academyEmail?: string | null;
  officeHours?: string | null;
  socialLinks: ConfiguredSocialLink[];
}

function SocialLinkIcon({ kind }: { kind: ConfiguredSocialLink['key'] }) {
  switch (kind) {
    case 'whatsapp':
      return <MessageCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'youtube':
      return <PlayCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    case 'linkedin':
    case 'x':
    case 'facebook':
    case 'instagram':
      return <Share2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <Globe className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />;
  }
}

export function ContactOfficeCard({
  orgName,
  introBody,
  address,
  supportPhone,
  secondaryPhone,
  primaryEmail,
  academyEmail,
  officeHours,
  socialLinks,
}: ContactOfficeCardProps) {
  const whatsappLink = socialLinks.find((item) => item.key === 'whatsapp') ?? null;
  const otherSocials = socialLinks.filter((item) => item.key !== 'whatsapp');

  return (
    <div
      data-theme="dark"
      className="rounded-2xl border border-emerald-950/20 bg-[#024526] p-6 text-white shadow-[var(--shadow-sm)] sm:p-7"
    >
      <Badge label="Accra Office" tone="inverse" />
      <h2 className="mt-3 text-xl font-bold tracking-tight text-white">
        Advisory &amp; <span translate="no">TSL Academy</span> Desk
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-emerald-100/90">{introBody}</p>

      <dl className="mt-6 space-y-5 border-t border-white/15 pt-6 text-sm">
        <div className="flex items-start gap-3">
          <MapPin
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
              Office Address
            </dt>
            <dd className="mt-1 leading-relaxed text-emerald-50">{address}</dd>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <Phone
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
              Direct Telephone
            </dt>
            <dd className="mt-1 space-y-1.5 tabular-nums">
              <a
                href={normalizePhoneHref(supportPhone)}
                className="inline-flex min-h-11 items-center text-white underline-offset-4 transition-colors hover:text-amber-200 hover:underline"
              >
                {supportPhone}
              </a>
              {secondaryPhone ? (
                <div>
                  <a
                    href={normalizePhoneHref(secondaryPhone)}
                    className="inline-flex min-h-11 items-center text-emerald-50 underline-offset-4 transition-colors hover:text-amber-200 hover:underline"
                  >
                    {secondaryPhone}
                  </a>
                </div>
              ) : null}
            </dd>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <Mail
            className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <dt className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
              Official Email Desks
            </dt>
            <dd className="mt-1 space-y-1.5">
              <a
                href={`mailto:${primaryEmail}`}
                translate="no"
                className="inline-flex min-h-11 items-center break-all text-white underline-offset-4 transition-colors hover:text-amber-200 hover:underline"
              >
                {primaryEmail}
              </a>
              {academyEmail && academyEmail.toLowerCase() !== primaryEmail.toLowerCase() ? (
                <div>
                  <a
                    href={`mailto:${academyEmail}`}
                    className="inline-flex min-h-11 flex-wrap items-center gap-x-1.5 text-xs text-emerald-100 underline-offset-4 transition-colors hover:text-white hover:underline"
                  >
                    <span>Executive Desk &amp; Nominations:</span>
                    <span translate="no" className="break-all font-semibold text-white">
                      {academyEmail}
                    </span>
                  </a>
                </div>
              ) : null}
            </dd>
          </div>
        </div>

        {officeHours ? (
          <div className="flex items-start gap-3">
            <Clock
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <dt className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
                Office Hours
              </dt>
              <dd className="mt-1 text-emerald-50">{officeHours}</dd>
            </div>
          </div>
        ) : null}
      </dl>

      {/* WhatsApp & Official Channels — Rendered ONLY when configured in site_settings */}
      {whatsappLink || otherSocials.length > 0 ? (
        <div className="mt-6 border-t border-white/15 pt-5">
          <p className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
            Verified Channels
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {whatsappLink ? (
              <a
                href={whatsappLink.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <SocialLinkIcon kind="whatsapp" />
                <span>WhatsApp Desk</span>
                <ExternalLink className="h-4 w-4 opacity-80" strokeWidth={1.75} aria-hidden="true" />
              </a>
            ) : null}

            {otherSocials.map((social) => (
              <a
                key={social.key}
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${orgName} on ${social.label} (opens in a new tab)`}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                <SocialLinkIcon kind={social.key} />
                <span>{social.label}</span>
                <ExternalLink className="h-4 w-4 opacity-80" strokeWidth={1.75} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
