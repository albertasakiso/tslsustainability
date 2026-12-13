import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { ButtonLink, Section, SectionHeader, Stat } from '../../ui';
import { resolveCmsCta } from '../../../lib/cmsSafety';
import { asRecordArray } from '../../../lib/format';
import type { CmsSectionRow, GalleryMediaRow } from '../../../context/CmsContext';

export function HomeSummitSection({
  summit,
  photos,
}: {
  summit?: CmsSectionRow;
  photos: GalleryMediaRow[];
}) {
  const summitFacts = asRecordArray<{ label?: string; value?: string }>(summit?.items);
  const mosaic = photos.slice(0, 5);
  const primaryCta = resolveCmsCta(summit, 'primary', {
    label: 'Summit Recap',
    url: '/events/africa-global-esg-summit-2025',
  });
  const secondaryCta = resolveCmsCta(summit, 'secondary', {
    label: 'Open Media Gallery',
    url: '/gallery',
  });

  return (
    <Section tone="plain" padding="md" border="bottom" container="default">
      <SectionHeader
        eyebrow={summit?.eyebrow || 'Flagship Convening'}
        title={summit?.title || 'Convening Africa’s ESG & Sustainability Reporting Community'}
        lede={
          summit?.body ||
          summit?.subtitle ||
          'Held on 1–2 September 2025 at the Mövenpick Ambassador Hotel in Accra, the 1st Africa Global ESG & Sustainability Reporting Summit brought together over 200 delegates from ministries, financial institutions, assurance firms, and listed companies.'
        }
        action={
          primaryCta || secondaryCta ? (
            <div className="flex flex-wrap items-center gap-4">
              {primaryCta ? (
                <ButtonLink
                  to={primaryCta.url}
                  external={primaryCta.external}
                  variant="secondary"
                  size="sm"
                >
                  {primaryCta.label}
                </ButtonLink>
              ) : null}
              {secondaryCta ? (
                <ButtonLink
                  to={secondaryCta.url}
                  external={secondaryCta.external}
                  variant="link"
                  className="min-h-11 py-2"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  {secondaryCta.label}
                </ButtonLink>
              ) : null}
            </div>
          ) : undefined
        }
      />

      {summitFacts.length > 0 ? (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {summitFacts.map((item, idx) => (
            <Stat
              key={`${item.label}-${idx}`}
              label={item.label || 'Summit Record'}
              value={item.value || ''}
            />
          ))}
        </div>
      ) : null}

      {mosaic.length > 0 ? (
        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:grid-rows-2">
          {mosaic.map((photo, idx) => {
            const isLead = idx === 0;
            return (
              <Link
                key={photo.id}
                to="/gallery"
                className={`group relative block overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 ${
                  isLead ? 'col-span-2 lg:col-span-2 lg:row-span-2' : 'col-span-1'
                }`}
              >
                <img
                  src={photo.image_url}
                  alt={photo.alt_text || photo.title || 'TSL Sustainability summit photograph'}
                  width={isLead ? 900 : 480}
                  height={isLead ? 600 : 320}
                  loading="lazy"
                  decoding="async"
                  className={`w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03] ${
                    isLead ? 'aspect-[16/10] lg:h-full lg:aspect-auto' : 'aspect-[4/3]'
                  }`}
                />
                {photo.title || photo.caption ? (
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/85 via-slate-950/40 to-transparent px-4 py-3 text-xs font-medium text-white">
                    <span className="line-clamp-2">{photo.title || photo.caption}</span>
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ) : null}
    </Section>
  );
}
