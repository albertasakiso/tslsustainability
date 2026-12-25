import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  GraduationCap,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useCms } from '../../../context/CmsContext';
import { Badge, Button, ButtonLink, Card } from '../../ui';

type EntityTypeKey =
  | 'gse_listed'
  | 'bog_bank'
  | 'nic_insurer'
  | 'extractive_energy'
  | 'large_private'
  | 'public_sector';

type FiscalYearEndKey = 'dec_31' | 'mar_31' | 'jun_30' | 'sep_30';
type MaturityScore = 0 | 1 | 2;

interface ReadinessAnswers {
  entityType: EntityTypeKey | null;
  fiscalYearEnd: FiscalYearEndKey | null;
  boardOversight: MaturityScore | null;
  materiality: MaturityScore | null;
  ghgData: MaturityScore | null;
  assuranceControls: MaturityScore | null;
}

const ENTITY_OPTIONS: { value: EntityTypeKey; label: string; detail: string }[] = [
  {
    value: 'gse_listed',
    label: 'GSE Listed Issuer',
    detail: 'Equity or fixed-income issuer listed on the Ghana Stock Exchange.',
  },
  {
    value: 'bog_bank',
    label: 'Bank of Ghana Regulated Bank / SDI',
    detail: 'Universal bank, savings and loans, or deposit-taking financial institution.',
  },
  {
    value: 'nic_insurer',
    label: 'NIC Regulated Insurer / Pensions',
    detail: 'Life, non-life, reinsurance, or NPRA-supervised pension trustee.',
  },
  {
    value: 'extractive_energy',
    label: 'Mining, Oil & Gas, or Power Utility',
    detail: 'Extractive operator, petroleum licensee, power generator/distributor, or major SOE.',
  },
  {
    value: 'large_private',
    label: 'Large Private Company (Act 992)',
    detail: 'Unlisted large corporate or subsidiary within Ghana Companies Act, 2019 thresholds.',
  },
  {
    value: 'public_sector',
    label: 'Public Sector, NGO, or Emerging Enterprise',
    detail: 'Public agency, development partner, or voluntary early-adopting SME.',
  },
];

const FISCAL_YEAR_OPTIONS: { value: FiscalYearEndKey; label: string; firstYearNote: string }[] = [
  { value: 'dec_31', label: '31 December', firstYearNote: '31 December' },
  { value: 'mar_31', label: '31 March', firstYearNote: '31 March' },
  { value: 'jun_30', label: '30 June', firstYearNote: '30 June' },
  { value: 'sep_30', label: '30 September', firstYearNote: '30 September' },
];

const MATURITY_QUESTIONS: {
  key: 'boardOversight' | 'materiality' | 'ghgData' | 'assuranceControls';
  number: string;
  question: string;
  options: { score: MaturityScore; label: string; detail: string }[];
  actionTitle: string;
  actionDetail: string;
  recommendedServiceSlug: string;
  recommendedProgramKeywords: string[];
}[] = [
  {
    key: 'boardOversight',
    number: 'Question 3 of 6',
    question: 'Board & Audit Committee ESG Oversight',
    options: [
      {
        score: 0,
        label: 'No formal governance charter yet',
        detail: 'Sustainability risks are not yet formally assigned in board or committee terms.',
      },
      {
        score: 1,
        label: 'Informal management updates',
        detail: 'Periodic CSR or operational updates occur without formal IFRS S1 oversight sign-off.',
      },
      {
        score: 2,
        label: 'Board-approved charter & audit oversight',
        detail: 'Documented governance charter, executive owner, and regular audit committee review.',
      },
    ],
    actionTitle: 'Formalize Board & Audit Committee Sustainability Governance',
    actionDetail:
      'Adopt an IFRS S1-aligned board oversight charter, appoint an executive reporting owner, and integrate sustainability disclosures into the Audit & Risk Committee calendar.',
    recommendedServiceSlug: 'esg-strategy-board-governance',
    recommendedProgramKeywords: ['board', 'governance', 'ifrs'],
  },
  {
    key: 'materiality',
    number: 'Question 4 of 6',
    question: 'Sustainability Materiality Assessment',
    options: [
      {
        score: 0,
        label: 'Not yet initiated',
        detail: 'No structured identification of sustainability-related financial risks or SASB topics.',
      },
      {
        score: 1,
        label: 'Initial stakeholder or CSR review only',
        detail: 'Topics identified qualitatively without linkage to financial statements or cash flows.',
      },
      {
        score: 2,
        label: 'Documented IFRS S1 financial materiality matrix',
        detail: 'Material risks and opportunities mapped to SASB industry topics and enterprise risk registers.',
      },
    ],
    actionTitle: 'Complete an IFRS S1 Financial Materiality & Gap Diagnostic',
    actionDetail:
      'Map SASB industry disclosure topics against your financial statements, risk register, and capital allocation plans to establish auditable materiality judgements.',
    recommendedServiceSlug: 'esg-sustainability-reporting-ifrs-s1-s2',
    recommendedProgramKeywords: ['ifrs', 'preparers', 'reporting'],
  },
  {
    key: 'ghgData',
    number: 'Question 5 of 6',
    question: 'Scope 1 & Scope 2 GHG Emissions Data Readiness',
    options: [
      {
        score: 0,
        label: 'Raw utility & fuel records decentralized',
        detail: 'Generator diesel logs, fleet fuel receipts, and ECG/NEDCo bills are not consolidated.',
      },
      {
        score: 1,
        label: 'Partial activity data collected',
        detail: 'Core sites tracked, but organizational boundaries and emission factors lack formal control.',
      },
      {
        score: 2,
        label: 'Consolidated Scope 1 & 2 GHG inventory',
        detail: 'Boundary-matched fuel and electricity activity data calculated using documented GHG Protocol factors.',
      },
    ],
    actionTitle: 'Build a Verifiable Scope 1 & Scope 2 GHG Emissions Baseline',
    actionDetail:
      'Consolidate standby generator diesel, corporate fleet fuel, and ECG/NEDCo grid electricity bills under GHG Protocol boundaries with version-controlled emission factors.',
    recommendedServiceSlug: 'scope-1-2-ghg-accounting-transparency',
    recommendedProgramKeywords: ['scope', 'ghg', 'emissions'],
  },
  {
    key: 'assuranceControls',
    number: 'Question 6 of 6',
    question: 'Pre-Assurance Controls & ISSA 5000 Documentation',
    options: [
      {
        score: 0,
        label: 'No formal controls or workpapers',
        detail: 'Disclosure data is assembled ad hoc without reconciliation logs or internal audit review.',
      },
      {
        score: 1,
        label: 'Draft templates in progress',
        detail: 'Initial spreadsheets exist, but source evidence trails and sign-off reviews are incomplete.',
      },
      {
        score: 2,
        label: 'Audit-ready evidence pack & internal review',
        detail: 'Methodology narratives, source invoices, and management assertions reviewed for ISSA 5000 readiness.',
      },
    ],
    actionTitle: 'Establish ISSA 5000 Internal Controls & Pre-Assurance Evidence Pack',
    actionDetail:
      'Document calculation methodologies, retain source invoices, and run a Year-1 internal audit dry run ahead of mandatory Year-2 external limited assurance.',
    recommendedServiceSlug: 'limited-assurance-audit-readiness',
    recommendedProgramKeywords: ['assurance', 'issa', 'audit'],
  },
];

function computeComplianceWave(
  entityType: EntityTypeKey,
  fiscalYearEnd: FiscalYearEndKey
): {
  waveLabel: string;
  waveShort: string;
  waveTone: 'amber' | 'teal' | 'emerald';
  firstMandatoryPeriod: string;
  assuranceDeadline: string;
  entitySummary: string;
} {
  const fySuffix = FISCAL_YEAR_OPTIONS.find((f) => f.value === fiscalYearEnd)?.firstYearNote || '31 December';
  const isDec = fiscalYearEnd === 'dec_31';

  if (
    entityType === 'gse_listed' ||
    entityType === 'bog_bank' ||
    entityType === 'nic_insurer' ||
    entityType === 'extractive_energy'
  ) {
    const firstYear = isDec ? '2027' : '2028';
    const secondYear = isDec ? '2028' : '2029';
    return {
      waveLabel: '1 January 2027 — Significant Public Interest Entity (SPIE)',
      waveShort: 'Wave 1 · 1 Jan 2027 (SPIE)',
      waveTone: 'amber',
      firstMandatoryPeriod: `Annual reporting period commencing on or after 1 January 2027 (first statutory year-end: ${fySuffix} ${firstYear}).`,
      assuranceDeadline: `Mandatory Year-2 ISSA 5000 Limited Assurance applies to the period ending ${fySuffix} ${secondYear}.`,
      entitySummary:
        'Under the Institute of Chartered Accountants, Ghana (ICAG) roadmap, GSE-listed issuers, regulated financial institutions, insurers, and major extractive/energy enterprises fall in the first mandatory IFRS S1 & S2 cohort.',
    };
  }

  if (entityType === 'large_private') {
    const firstYear = isDec ? '2028' : '2029';
    const secondYear = isDec ? '2029' : '2030';
    return {
      waveLabel: '1 January 2028 — Other Mandatory Adopter (OMA)',
      waveShort: 'Wave 2 · 1 Jan 2028 (OMA)',
      waveTone: 'teal',
      firstMandatoryPeriod: `Annual reporting period commencing on or after 1 January 2028 (first statutory year-end: ${fySuffix} ${firstYear}).`,
      assuranceDeadline: `Mandatory Year-2 ISSA 5000 Limited Assurance applies to the period ending ${fySuffix} ${secondYear}.`,
      entitySummary:
        'Large private companies under the Companies Act, 2019 (Act 992) and designated Other Mandatory Adopters transition into mandatory IFRS S1 & S2 reporting in Wave 2, with voluntary dry-run preparation encouraged during 2026–2027.',
    };
  }

  return {
    waveLabel: 'Voluntary Early Adoption Track (2024 – 2026+)',
    waveShort: 'Voluntary Adoption Track',
    waveTone: 'emerald',
    firstMandatoryPeriod: `Voluntary adoption available immediately (target baseline year-end: ${fySuffix} ${isDec ? '2026' : '2027'}).`,
    assuranceDeadline:
      'External ISSA 5000 limited assurance is voluntary unless required by lenders, development finance institutions, or international supply-chain buyers.',
    entitySummary:
      'Public sector entities, NGOs, and emerging enterprises are not currently in the 2027–2028 statutory waves, though voluntary IFRS S1 & S2 alignment strengthens access to green finance, DFI facilities, and multinational supply chains.',
  };
}

export function IfrsReadinessChecker() {
  const { programs } = useCms();
  const [answers, setAnswers] = useState<ReadinessAnswers>({
    entityType: null,
    fiscalYearEnd: null,
    boardOversight: null,
    materiality: null,
    ghgData: null,
    assuranceControls: null,
  });

  const answeredCount = [
    answers.entityType,
    answers.fiscalYearEnd,
    answers.boardOversight,
    answers.materiality,
    answers.ghgData,
    answers.assuranceControls,
  ].filter((v) => v !== null).length;

  const isComplete = answeredCount === 6;

  const scorecard = useMemo(() => {
    if (
      !answers.entityType ||
      !answers.fiscalYearEnd ||
      answers.boardOversight === null ||
      answers.materiality === null ||
      answers.ghgData === null ||
      answers.assuranceControls === null
    ) {
      return null;
    }

    const wave = computeComplianceWave(answers.entityType, answers.fiscalYearEnd);
    const totalScore =
      answers.boardOversight +
      answers.materiality +
      answers.ghgData +
      answers.assuranceControls;

    const band: {
      name: 'Foundation' | 'Developing' | 'Assurance-Ready';
      tone: 'amber' | 'teal' | 'emerald';
      summary: string;
    } =
      totalScore <= 2
        ? {
            name: 'Foundation',
            tone: 'amber',
            summary:
              'Core governance charters, IFRS S1 materiality diagnostics, and Scope 1 & 2 emissions data collection should be initiated immediately to avoid late-stage compliance bottlenecks.',
          }
        : totalScore <= 5
          ? {
              name: 'Developing',
              tone: 'teal',
              summary:
                'Initial building blocks are underway. Focus the next two quarters on standardizing GHG boundaries, documenting IFRS S1/S2 templates, and testing internal audit controls.',
            }
          : {
              name: 'Assurance-Ready',
              tone: 'emerald',
              summary:
                'Your governance and data foundations are well positioned. Prioritize dry-run IFRS S1/S2 drafting and formal ISSA 5000 pre-assurance verification.',
            };

    // Rank priority actions by lowest dimension score first
    const rankedDimensions = MATURITY_QUESTIONS.map((q) => ({
      ...q,
      score: answers[q.key] as MaturityScore,
    })).sort((a, b) => a.score - b.score);

    const topActions = rankedDimensions.slice(0, 3);
    const primaryServiceSlug = topActions[0]?.recommendedServiceSlug || 'esg-sustainability-reporting-ifrs-s1-s2';
    const entityLabel =
      ENTITY_OPTIONS.find((o) => o.value === answers.entityType)?.label || 'Reporting Entity';

    // Match tailored TSL Academy programmes from live CMS catalogue
    const matchedPrograms = programs
      .map((prog) => {
        const hay = `${prog.slug} ${prog.title} ${prog.category ?? ''} ${prog.summary ?? ''}`.toLowerCase();
        let relevance = 0;
        topActions.forEach((act, idx) => {
          const weight = 3 - idx;
          if (act.recommendedProgramKeywords.some((kw) => hay.includes(kw))) {
            relevance += weight * 2;
          }
        });
        if (hay.includes('ifrs')) relevance += 1;
        return { prog, relevance };
      })
      .filter((item) => item.relevance > 0)
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 3)
      .map((item) => item.prog);

    const rfpParams = new URLSearchParams({
      tab: 'rfp',
      service: primaryServiceSlug,
      subject: `IFRS S1/S2 Readiness Proposal — ${entityLabel} (${band.name})`,
    });

    return {
      wave,
      totalScore,
      band,
      topActions,
      rfpUrl: `/contact?${rfpParams.toString()}`,
      matchedPrograms,
    };
  }, [answers, programs]);

  function resetChecker() {
    setAnswers({
      entityType: null,
      fiscalYearEnd: null,
      boardOversight: null,
      materiality: null,
      ghgData: null,
      assuranceControls: null,
    });
  }

  return (
    <div className="rounded-3xl border border-[#0C6460]/25 bg-white p-5 shadow-[var(--shadow-sm)] sm:p-8">
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end">
        <div className="max-w-2xl">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.14em] text-[#0C6460] uppercase">
            <ClipboardCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Interactive Compliance Diagnostic</span>
          </p>
          <h2
            id="readiness-checker-heading"
            className="mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl"
          >
            Ghana ICAG IFRS S1 &amp; S2 Readiness Checker
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Answer six structured governance and reporting questions to determine your statutory
            ICAG mandatory adoption wave, Year-2 ISSA&nbsp;5000 limited assurance deadline, and top
            three priority actions.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-right">
            <p className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              Progress
            </p>
            <p className="font-mono text-sm font-bold text-[#024526] tabular-nums">
              {answeredCount} / 6 answered
            </p>
          </div>
          {answeredCount > 0 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={resetChecker}
              iconLeft={<RotateCcw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
            >
              Reset
            </Button>
          ) : null}
        </div>
      </div>

      {/* Questions Grid */}
      <div className="mt-6 space-y-8">
        {/* Q1: Entity Classification */}
        <fieldset>
          <legend className="text-sm font-bold text-slate-900">
            <span className="mr-2 font-mono text-xs font-bold text-[#0C6460] uppercase">
              Question 1 of 6
            </span>
            Entity Classification Under Ghana’s ICAG Roadmap
          </legend>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ENTITY_OPTIONS.map((opt) => {
              const selected = answers.entityType === opt.value;
              return (
                <label
                  key={opt.value}
                  className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                    selected
                      ? 'border-[#0C6460] bg-[#EFFDFC]'
                      : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="ifrs_entity_type"
                    checked={selected}
                    onChange={() => setAnswers((prev) => ({ ...prev, entityType: opt.value }))}
                    className="mt-1 h-4 w-4 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-slate-900">{opt.label}</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                      {opt.detail}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Q2: Fiscal Year-End */}
        <fieldset>
          <legend className="text-sm font-bold text-slate-900">
            <span className="mr-2 font-mono text-xs font-bold text-[#0C6460] uppercase">
              Question 2 of 6
            </span>
            Statutory Financial Reporting Year-End
          </legend>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {FISCAL_YEAR_OPTIONS.map((opt) => {
              const selected = answers.fiscalYearEnd === opt.value;
              return (
                <label
                  key={opt.value}
                  className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-semibold transition-colors ${
                    selected
                      ? 'border-[#0C6460] bg-[#EFFDFC] text-[#024526]'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="ifrs_fiscal_year_end"
                    checked={selected}
                    onChange={() => setAnswers((prev) => ({ ...prev, fiscalYearEnd: opt.value }))}
                    className="h-4 w-4 shrink-0"
                  />
                  <span>{opt.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Q3–Q6: Maturity Dimensions */}
        <div className="space-y-6">
          {MATURITY_QUESTIONS.map((q) => (
            <fieldset key={q.key} className="border-t border-slate-100 pt-5">
              <legend className="text-sm font-bold text-slate-900">
                <span className="mr-2 font-mono text-xs font-bold text-[#0C6460] uppercase">
                  {q.number}
                </span>
                {q.question}
              </legend>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                {q.options.map((opt) => {
                  const selected = answers[q.key] === opt.score;
                  return (
                    <label
                      key={opt.score}
                      className={`flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                        selected
                          ? 'border-[#0C6460] bg-[#EFFDFC]'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`ifrs_${q.key}`}
                        checked={selected}
                        onChange={() =>
                          setAnswers((prev) => ({ ...prev, [q.key]: opt.score }))
                        }
                        className="mt-1 h-4 w-4 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-slate-900">{opt.label}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">
                          {opt.detail}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
        </div>
      </div>

      {/* Live Personalized Scorecard Output */}
      <div aria-live="polite" className="mt-8 border-t border-slate-200 pt-7">
        {!isComplete || !scorecard ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/80 px-5 py-6 text-center">
            <p className="text-sm font-semibold text-slate-800">
              Complete all 6 questions above to generate your personalized Ghana ICAG IFRS&nbsp;S1
              &amp; S2 Readiness Scorecard.
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {6 - answeredCount} {6 - answeredCount === 1 ? 'question' : 'questions'} remaining. No
              email or registration is required to view your instant diagnostic.
            </p>
          </div>
        ) : (
          <div className="space-y-6 rounded-2xl border border-[#0C6460]/30 bg-[#EFFDFC]/55 p-5 sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#0C6460]/20 pb-5">
              <div>
                <p className="text-xs font-bold tracking-[0.14em] text-[#0C6460] uppercase">
                  Instant Diagnostic Scorecard
                </p>
                <h3 className="mt-1 text-xl font-bold text-[#024526] sm:text-2xl">
                  Readiness Band: {scorecard.band.name} ({scorecard.totalScore} / 8)
                </h3>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-700">
                  {scorecard.band.summary}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge label={scorecard.wave.waveShort} tone={scorecard.wave.waveTone} size="md" />
                <Badge
                  label={`Band: ${scorecard.band.name}`}
                  tone={scorecard.band.tone}
                  size="md"
                />
              </div>
            </div>

            {/* Statutory Wave & ISSA 5000 Assurance Milestones */}
            <div className="grid gap-4 md:grid-cols-2">
              <Card tone="plain" padding="md">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#0C6460] uppercase">
                  <CalendarClock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Statutory ICAG Mandatory Wave
                </p>
                <p className="mt-2 font-display text-base font-bold text-slate-900">
                  {scorecard.wave.waveLabel}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {scorecard.wave.firstMandatoryPeriod}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  {scorecard.wave.entitySummary}
                </p>
              </Card>

              <Card tone="plain" padding="md">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#0C6460] uppercase">
                  <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Year-2 ISSA 5000 Limited Assurance
                </p>
                <p className="mt-2 font-display text-base font-bold text-slate-900">
                  External Limited Assurance Milestone
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                  {scorecard.wave.assuranceDeadline}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  Documented internal controls, GHG calculation workpapers, and evidence logs built
                  during Year 1 significantly reduce remediation cost prior to external review.
                </p>
              </Card>
            </div>

            {/* Top 3 Priority Actions */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h4 className="text-sm font-bold tracking-wide text-slate-900 uppercase">
                Top 3 Priority Actions for Your Organization
              </h4>
              <ol role="list" className="mt-4 space-y-3">
                {scorecard.topActions.map((act, idx) => (
                  <li
                    key={act.key}
                    className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5"
                  >
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#024526] font-mono text-xs font-bold text-white tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">{act.actionTitle}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        {act.actionDetail}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {/* 1-Click Conversion CTAs & Tailored TSL Academy Programmes */}
            <div className="grid gap-5 lg:grid-cols-12 lg:items-center">
              <div className="space-y-3 lg:col-span-5">
                <p className="text-xs font-bold tracking-wider text-[#024526] uppercase">
                  Recommended Next Step
                </p>
                <ButtonLink
                  to={scorecard.rfpUrl}
                  variant="primary"
                  size="lg"
                  className="w-full justify-center"
                  iconRight={<ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />}
                >
                  Request Advisory Proposal
                </ButtonLink>
                <p className="text-xs leading-relaxed text-slate-600">
                  Opens our proposal form pre-filled with your priority scope and readiness profile.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-7">
                <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-[#0C6460] uppercase">
                  <GraduationCap className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Tailored <span translate="no">TSL Academy</span> Programmes
                </p>
                {scorecard.matchedPrograms.length > 0 ? (
                  <ul role="list" className="mt-3 divide-y divide-slate-100">
                    {scorecard.matchedPrograms.map((prog) => (
                      <li
                        key={prog.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {prog.title}
                          </p>
                          {prog.duration_label ? (
                            <p className="text-xs text-slate-600">{prog.duration_label}</p>
                          ) : null}
                        </div>
                        <Link
                          to={`/academy/${prog.slug}`}
                          className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#0C6460] transition-colors hover:bg-[#EFFDFC] hover:text-[#024526]"
                        >
                          View Syllabus
                          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-xs text-slate-600">
                      Explore ISSB-aligned executive training cohorts for finance, audit, and board teams.
                    </p>
                    <Link
                      to="/academy"
                      className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-semibold text-[#0C6460] hover:underline"
                    >
                      Browse Catalogue
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#0C6460]/15 pt-4 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#0C6460]" strokeWidth={1.75} aria-hidden="true" />
                Indicative guidance aligned with ICAG’s published IFRS S1 &amp; S2 adoption schedule.
              </span>
              <button
                type="button"
                onClick={resetChecker}
                className="inline-flex min-h-11 items-center gap-1 font-semibold text-[#0C6460] underline-offset-4 hover:underline"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Adjust Answers
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
