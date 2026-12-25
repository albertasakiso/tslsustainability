import { useState } from 'react';
import {
  Check,
  Clock,
  Copy,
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
import { normalizeGhanaPostGps } from '../../../lib/ghanaPostGps';
import { Badge, useToast } from '../../ui';
import type { ConfiguredSocialLink } from './engageUtils';

interface ContactOfficeCardProps {
  orgName: string;
  introBody: string;
  address?: string | null;
  ghanaPostGps?: string | null;
  supportPhone?: string | null;
  secondaryPhone?: string | null;
  tertiaryPhone?: string | null;
  primaryEmail?: string | null;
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
  ghanaPostGps,
  supportPhone,
  secondaryPhone,
  tertiaryPhone,
  primaryEmail,
  academyEmail,
  officeHours,
  socialLinks,
}: ContactOfficeCardProps) {
  const { notify } = useToast();
  const [copiedGps, setCopiedGps] = useState(false);

  const whatsappLink = socialLinks.find((item) => item.key === 'whatsapp') ?? null;
  const otherSocials = socialLinks.filter((item) => item.key !== 'whatsapp');

  const cleanAddress = address?.trim() || '';
  const normalizedGps = normalizeGhanaPostGps(ghanaPostGps);
  const visiblePhones = Array.from(
    new Set(
      [supportPhone, secondaryPhone, tertiaryPhone]
        .map((p) => (typeof p === 'string' ? p.trim() : ''))
        .filter((p) => p.length > 0)
    )
  );
  const cleanPrimaryEmail = primaryEmail?.trim() || '';
  const cleanAcademyEmail =
    academyEmail?.trim() &&
    academyEmail.trim().toLowerCase() !== cleanPrimaryEmail.toLowerCase()
      ? academyEmail.trim()
      : '';
  const hasContactDetails = Boolean(
    cleanAddress ||
      normalizedGps ||
      visiblePhones.length > 0 ||
      cleanPrimaryEmail ||
      cleanAcademyEmail ||
      officeHours
  );

  async function handleCopyGps() {
    if (!normalizedGps) return;
    try {
      await navigator.clipboard.writeText(normalizedGps);
      setCopiedGps(true);
      notify({
        title: 'GhanaPostGPS copied',
        description: `${normalizedGps} copied to your clipboard.`,
        tone: 'success',
      });
      window.setTimeout(() => setCopiedGps(false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  }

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

      {hasContactDetails ? (
        <ul role="list" className="mt-6 space-y-5 border-t border-white/15 pt-6 text-sm">
          {cleanAddress ? (
            <li className="flex items-start gap-3">
              <MapPin
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
                  Office Address
                </p>
                <p className="mt-1 leading-relaxed text-emerald-50 break-words">{cleanAddress}</p>
              </div>
            </li>
          ) : null}

          {normalizedGps ? (
            <li className="flex items-start gap-3">
              <MapPin
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
                  GhanaPostGPS Digital Address
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <code
                    translate="no"
                    className="inline-flex items-center rounded-lg border border-amber-300/35 bg-white/10 px-3 py-1.5 font-mono text-sm font-bold tracking-wider text-amber-200 tabular-nums"
                  >
                    {normalizedGps}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyGps()}
                    aria-label={`Copy GhanaPostGPS address ${normalizedGps}`}
                    className="inline-flex min-h-11 touch-manipulation items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/20"
                  >
                    {copiedGps ? (
                      <>
                        <Check className="h-4 w-4 text-emerald-300" strokeWidth={2} aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        <span>Copy GPS</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </li>
          ) : null}

          {visiblePhones.length > 0 ? (
            <li className="flex items-start gap-3">
              <Phone
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
                  Direct Telephone
                </p>
                <div className="mt-1 flex flex-col items-start gap-0.5 tabular-nums">
                  {visiblePhones.map((phone, idx) => (
                    <a
                      key={phone}
                      href={normalizePhoneHref(phone)}
                      className={`inline-flex min-h-11 items-center underline-offset-4 transition-colors hover:text-amber-200 hover:underline ${
                        idx === 0 ? 'font-medium text-white' : 'text-emerald-50'
                      }`}
                    >
                      {phone}
                    </a>
                  ))}
                </div>
              </div>
            </li>
          ) : null}

          {cleanPrimaryEmail || cleanAcademyEmail ? (
            <li className="flex items-start gap-3">
              <Mail
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
                  Official Email Desks
                </p>
                <div className="mt-1 space-y-1.5">
                  {cleanPrimaryEmail ? (
                    <a
                      href={`mailto:${cleanPrimaryEmail}`}
                      translate="no"
                      className="inline-flex min-h-11 items-center break-all text-white underline-offset-4 transition-colors hover:text-amber-200 hover:underline"
                    >
                      {cleanPrimaryEmail}
                    </a>
                  ) : null}
                  {cleanAcademyEmail ? (
                    <div>
                      <a
                        href={`mailto:${cleanAcademyEmail}`}
                        className="inline-flex min-h-11 flex-wrap items-center gap-x-1.5 text-xs text-emerald-100 underline-offset-4 transition-colors hover:text-white hover:underline"
                      >
                        <span>Executive Desk &amp; Nominations:</span>
                        <span translate="no" className="break-all font-semibold text-white">
                          {cleanAcademyEmail}
                        </span>
                      </a>
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          ) : null}

          {officeHours ? (
            <li className="flex items-start gap-3">
              <Clock
                className="mt-0.5 h-5 w-5 shrink-0 text-amber-300"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-emerald-200 uppercase">
                  Office Hours
                </p>
                <p className="mt-1 text-emerald-50">{officeHours}</p>
              </div>
            </li>
          ) : null}
        </ul>
      ) : null}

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
