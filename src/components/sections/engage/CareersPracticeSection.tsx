import { Building2, Compass, GraduationCap } from 'lucide-react';
import type { CmsSectionRow } from '../../../context/CmsContext';
import { asRecordArray } from '../../../lib/format';
import { Card, IconBadge, SectionHeader } from '../../ui';

const PRACTICE_PILLAR_ICONS = [Building2, Compass, GraduationCap] as const;

const FALLBACK_PRACTICE_PILLARS = [
  {
    title: 'Hybrid Working Based in Accra',
    description:
      'Positions are anchored at our office in Teshie-Nungua Estates, Accra, combining scheduled in-person collaboration, client engagements, and executive workshops with hybrid flexibility.',
  },
  {
    title: 'Multidisciplinary Practice Structure',
    description:
      'Advisors, researchers, trainers, and operational specialists work together across IFRS S1 and S2 reporting readiness, greenhouse gas accounting, limited assurance preparation, and institutional governance.',
  },
  {
    title: 'Early Careers and Mentorship',
    description:
      'Alongside experienced specialist roles, TSL Sustainability operates a structured Graduate Analyst Programme and three-to-six-month internships with direct supervision from senior advisors.',
  },
];

export function CareersPracticeSection({ section }: { section?: CmsSectionRow }) {
  const cmsPillars = asRecordArray<{ title?: string; description?: string }>(section?.items).filter(
    (item) => Boolean(item.title?.trim() || item.description?.trim())
  );
  const pillars = cmsPillars.length > 0 ? cmsPillars : FALLBACK_PRACTICE_PILLARS;

  return (
    <div>
      <SectionHeader
        eyebrow={section?.eyebrow || 'Working at TSL Sustainability'}
        title={section?.title || 'How Our Practice Works'}
        lede={
          section?.subtitle ||
          section?.body ||
          'Our teams operate from Accra across advisory mandates, empirical sustainability research, and executive education delivered through TSL Academy.'
        }
        className="mb-8"
      />

      <div className="grid gap-6 md:grid-cols-3">
        {pillars.map((pillar, idx) => {
          const Icon = PRACTICE_PILLAR_ICONS[idx % PRACTICE_PILLAR_ICONS.length];
          return (
            <Card key={`${pillar.title}-${idx}`} tone="plain" padding="md">
              <IconBadge
                icon={<Icon className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />}
                tone="teal"
                size="md"
              />
              <h3 className="mt-4 text-base font-bold text-slate-900">{pillar.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{pillar.description}</p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
