import { Building2, Compass, GraduationCap } from 'lucide-react';
import { Card, IconBadge, SectionHeader } from '../../ui';

const PRACTICE_PILLARS = [
  {
    icon: Building2,
    title: 'Hybrid Working Based in Accra',
    description:
      'Positions are anchored at our office in Teshie-Nungua Estates, Accra, combining scheduled in-person collaboration, client engagements, and executive workshops with hybrid flexibility.',
  },
  {
    icon: Compass,
    title: 'Multidisciplinary Practice Structure',
    description:
      'Advisors, researchers, trainers, and operational specialists work together across IFRS S1 and S2 reporting readiness, greenhouse gas accounting, limited assurance preparation, and institutional governance.',
  },
  {
    icon: GraduationCap,
    title: 'Early Careers and Mentorship',
    description:
      'Alongside experienced specialist roles, TSL Sustainability operates a structured Graduate Analyst Programme and three-to-six-month internships with direct supervision from senior advisors.',
  },
] as const;

export function CareersPracticeSection() {
  return (
    <div>
      <SectionHeader
        eyebrow="Working at TSL Sustainability"
        title="How Our Practice Works"
        lede="Our teams operate from Accra across advisory mandates, empirical sustainability research, and executive education delivered through TSL Academy."
        className="mb-8"
      />

      <div className="grid gap-6 md:grid-cols-3">
        {PRACTICE_PILLARS.map((pillar) => {
          const Icon = pillar.icon;
          return (
            <Card key={pillar.title} tone="plain" padding="md">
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
