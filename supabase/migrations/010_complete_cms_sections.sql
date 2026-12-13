-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 010: Complete Public Page CMS Sections Coverage
-- Purpose: Seed idempotent CMS section rows for every public page hero,
--          section header, overview, and CTA band so admins can edit 100% of
--          frontend prose from /admin/cms without hardcoded copy.
-- Idempotent: Uses ON CONFLICT (page_slug, section_key) DO NOTHING so live
--             customized records are never overwritten.
-- ============================================================================

INSERT INTO public.cms_sections (
  page_slug,
  section_key,
  title,
  subtitle,
  eyebrow,
  body,
  cta_primary_label,
  cta_primary_url,
  cta_secondary_label,
  cta_secondary_url,
  media_url,
  media_alt,
  items,
  sort_order,
  is_published
)
VALUES
  -- --------------------------------------------------------------------------
  -- HOME PAGE (supplements existing: hero, workshop_spotlight, partner_reasons,
  --            academy_overview, summit_showcase)
  -- --------------------------------------------------------------------------
  (
    'home',
    'services_header',
    'Technical ESG & Sustainability Services',
    'Structured advisory mandates assisting corporate boards, finance teams, and sustainability officers from materiality review through ISSA 5000 limited assurance readiness.',
    'Advisory Practice Areas',
    NULL,
    'Explore All Practices',
    '/services',
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    15,
    true
  ),
  (
    'home',
    'events_header',
    'Upcoming TSL Events & Registration',
    'Reserve individual or corporate group seats with documented early-bird rates, 10% savings for teams of three or more, and proforma invoicing.',
    'Workshops & Executive Cohorts',
    NULL,
    'View All Events',
    '/events',
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    25,
    true
  ),
  (
    'home',
    'insights_header',
    'Latest Insights from TSL Sustainability',
    'Regulatory commentary, GHG accounting notes, and summit briefings authored by TSL Sustainability advisors and fellows.',
    'Technical Memos & Briefings',
    NULL,
    'Read All Insights',
    '/insights',
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    60,
    true
  ),
  (
    'home',
    'final_cta',
    'Prepare Your Organization for Mandatory IFRS S1 & S2 Reporting',
    'Speak with our Accra advisory desk regarding gap assessments, Scope 1 and 2 emissions accounting, ISSA 5000 pre-assurance preparation, or in-house TSL Academy cohorts.',
    'Advisory & Corporate Training',
    NULL,
    'Request Technical Proposal',
    '/contact?tab=rfp',
    'Contact Accra Office',
    '/contact',
    NULL,
    NULL,
    '[]'::jsonb,
    70,
    true
  ),
  (
    'home',
    'newsletter',
    'Receive Ghana IFRS S1 & S2 Regulatory Briefings',
    'Receive ICAG implementation updates, TSL Academy technical memos on Scope 1 and 2 disclosures, and upcoming workshop enrolment dates.',
    'Technical Memos & Cohort Notices',
    NULL,
    'Subscribe',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    80,
    true
  ),

  -- --------------------------------------------------------------------------
  -- ABOUT PAGE (supplements existing: overview, team, partners_and_ecosystem)
  -- --------------------------------------------------------------------------
  (
    'about',
    'hero',
    'About TSL Sustainability',
    'Advancing credible ESG governance, IFRS S1 and S2 reporting readiness, and executive sustainability education across Ghana and West Africa.',
    'Who We Are',
    NULL,
    'Explore Our Services',
    '/services',
    'Contact Our Office',
    '/contact',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group.webp',
    'TSL Sustainability delegates and leadership group photograph in Accra',
    '[]'::jsonb,
    5,
    true
  ),
  (
    'about',
    'mission_approach',
    'Standards-Grounded Practice for Developing Economies',
    'Our work is shaped by applied research into how structured sustainability reporting strengthens enterprise resilience across Ghana and African capital markets.',
    'Mission & Advisory Approach',
    'Every engagement links board oversight directly to accounting records, internal controls, and operational measurement rather than standalone narrative statements. Advisory methodologies reflect the Institute of Chartered Accountants, Ghana (ICAG) phased adoption schedule for IFRS S1 and IFRS S2, helping Significant Public Interest Entities and Other Mandatory Adopters prepare defensible disclosures ahead of mandatory limited assurance under ISSA 5000.',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    15,
    true
  ),
  (
    'about',
    'partners_header',
    'Institutional Partners, Sponsors & Participating Organizations',
    'Our summits, roundtables, and technical workshops bring together ministries, regulators, assurance firms, industry associations, and national media organizations across Ghana.',
    'Ecosystem & Convening Track Record',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    25,
    true
  ),
  (
    'about',
    'academy_link',
    'How TSL Sustainability Works Alongside TSL Academy',
    'TSL Academy operates as the dedicated executive education and capacity-building arm of TSL Sustainability.',
    'ISSB Training Partner · Capacity Building Arm',
    'Accredited as an ISSB Training Partner, TSL Academy translates technical standards into practical workshops, seminars, webinars, technical memos, and applied research for Ghanaian corporate teams. While our advisory division assists boards and reporting leads with materiality assessments, Scope 1 and 2 inventories, and ISSA 5000 pre-assurance controls, TSL Academy equips internal finance, risk, audit, and sustainability personnel to sustain those disclosure systems independently through in-person, virtual, and hybrid cohorts with QR-verifiable certificates.',
    'Explore TSL Academy',
    '/academy',
    'Verify a Certificate',
    '/verify',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-2.webp',
    'Corporate participants collaborating during a TSL Academy technical workshop in Accra',
    '[]'::jsonb,
    40,
    true
  ),
  (
    'about',
    'cta',
    'Engage Our Advisory or Academy Coordination Desk',
    'Contact our office in Teshie-Nungua Estates, Accra to discuss corporate ESG advisory proposals, board briefings, or institutional workshop nominations.',
    'Accra Office & Advisory Desk',
    NULL,
    'Contact TSL Sustainability',
    '/contact',
    'Browse Advisory Services',
    '/services',
    NULL,
    NULL,
    '[]'::jsonb,
    50,
    true
  ),

  -- --------------------------------------------------------------------------
  -- SERVICES PAGE
  -- --------------------------------------------------------------------------
  (
    'services',
    'hero',
    'ESG & Sustainability Advisory Services',
    'Board-level strategy, IFRS S1 and S2 sustainability disclosures, Scope 1 and 2 greenhouse gas inventories, and ISSA 5000 limited assurance readiness tailored for Ghanaian and African enterprises.',
    'Advisory Practices',
    NULL,
    'Request Technical Proposal',
    '/contact?tab=rfp',
    'Read Ghana ICAG Roadmap',
    '/esg',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp',
    'TSL Sustainability advisory practitioners and corporate executives in Accra',
    '[]'::jsonb,
    10,
    true
  ),
  (
    'services',
    'cta',
    'Need a Scope Proposal for Your Board or Reporting Team?',
    'Share your reporting deadline, sector, and assurance objectives to receive a formal scope and workplan from our Accra practice.',
    'Tailored Advisory Mandates',
    NULL,
    'Submit Proposal Request',
    '/contact?tab=rfp',
    'Explore TSL Academy',
    '/academy',
    NULL,
    NULL,
    '[]'::jsonb,
    20,
    true
  ),

  -- --------------------------------------------------------------------------
  -- ESG HUB PAGE (supplements existing: overview, ghana_ifrs_roadmap,
  --               assurance_and_ghg)
  -- --------------------------------------------------------------------------
  (
    'esg',
    'hero',
    'ESG & Sustainability Reporting Hub',
    'Authoritative guidance on Environmental, Social, and Governance pillars, Ghana''s ICAG IFRS S1 and S2 roadmap, Scope 1 and 2 GHG inventories, and ISSA 5000 limited assurance.',
    'ESG Knowledge Centre',
    NULL,
    'IFRS S1 & S2 Advisory',
    '/services/esg-sustainability-reporting-ifrs-s1-s2',
    'Join an Academy Workshop',
    '/academy',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/esg.webp',
    'Environmental, Social and Governance corporate reporting framework overview',
    '[]'::jsonb,
    5,
    true
  ),
  (
    'esg',
    'cta',
    'Request an IFRS S1 & S2 Readiness Assessment',
    'Discuss your entity''s ICAG classification, Scope 1 and 2 emissions inventory boundaries, or ISSA 5000 pre-assurance schedule with our Accra advisory team.',
    'Advisory & Pre-Assurance',
    NULL,
    'Request Advisory Proposal',
    '/contact?tab=rfp',
    'Join Preparers Workshop',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    NULL,
    NULL,
    '[]'::jsonb,
    40,
    true
  ),

  -- --------------------------------------------------------------------------
  -- ACADEMY PAGE (supplements existing: hero, offerings_and_reasons)
  -- --------------------------------------------------------------------------
  (
    'academy',
    'hero',
    'TSL Academy — ISSB Training Partner',
    'Practical executive education, IFRS S1 & S2 preparation workshops, GHG accounting clinics, and verifiable professional credentials for African corporate teams.',
    'Capacity Building Arm of TSL Sustainability',
    'TSL Academy bridges the gap between global sustainability standards and practical organizational reporting. Delivered in person in Accra, live online, and in hybrid corporate cohorts, our programmes equip finance, audit, risk, compliance, and sustainability professionals to produce credible disclosures.',
    'View Active Cohort',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    'Verify a Certificate',
    '/verify',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp',
    'TSL Academy facilitator presenting to corporate workshop participants',
    '[
      {"label": "Status", "value": "ISSB Training Partner"},
      {"label": "Formats", "value": "In-Person, Virtual & Hybrid"},
      {"label": "Credentials", "value": "QR-Verified Certificates of Participation & Completion"},
      {"label": "Group Enrolment", "value": "10% Discount for 3+ Corporate Delegates"}
    ]'::jsonb,
    10,
    true
  ),
  (
    'academy',
    'corporate_training',
    'Corporate & In-House Training Programmes',
    'TSL Academy delivers tailored in-house workshops for boards of directors, audit committees, finance departments, and cross-functional reporting teams preparing for Ghana''s mandatory IFRS S1 and S2 reporting timetable.',
    'Institutional Training',
    'Programmes can be delivered at your offices in Accra, at an executive training venue, or via live virtual classrooms. Institutions nominating three or more delegates to an open cohort receive a 10% group tuition reduction automatically.',
    'Request Corporate Proposal',
    '/contact?tab=academy',
    'Contact Advisory Desk',
    '/contact?tab=rfp',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-3.webp',
    'Corporate delegates collaborating during an in-house TSL Academy IFRS S1 and S2 session in Accra',
    '[]'::jsonb,
    30,
    true
  ),

  -- --------------------------------------------------------------------------
  -- EVENTS PAGE
  -- --------------------------------------------------------------------------
  (
    'events',
    'hero',
    'TSL Sustainability & TSL Academy Events',
    'Register for upcoming IFRS S1 and S2 executive workshops and virtual clinics, or browse archives of our Accra roundtables and the Africa Global ESG Summit.',
    'Workshops, Roundtables & Summits',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/panel.webp',
    'Panel speakers during the Africa Global ESG and Sustainability Reporting Summit in Accra',
    '[]'::jsonb,
    10,
    true
  ),
  (
    'events',
    'calendar_bar',
    'Live Events Calendar Subscription',
    'Subscribe to the live TSL Academy events feed to receive new workshop cohorts and roundtables directly in your calendar application.',
    'Calendar Sync',
    NULL,
    'Subscribe to Calendar (.ics)',
    '/calendar.ics',
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    20,
    true
  ),

  -- --------------------------------------------------------------------------
  -- INSIGHTS PAGE
  -- --------------------------------------------------------------------------
  (
    'insights',
    'hero',
    'Insights, Technical Memos & Summit Reports',
    'Practical guidance on IFRS S1 and S2 preparation, Ghana''s mandatory sustainability reporting milestones, Scope 1 and 2 greenhouse gas accounting, and flagship convening reports.',
    'Editorial & Research',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-3.webp',
    'Sustainability reporting preparers reviewing technical documentation at a TSL workshop in Accra',
    '[]'::jsonb,
    10,
    true
  ),

  -- --------------------------------------------------------------------------
  -- GALLERY PAGE
  -- --------------------------------------------------------------------------
  (
    'gallery',
    'hero',
    'Summit, Roundtable & TSL Academy Gallery',
    'Browse official photography archives from the 1st Africa Global ESG & Sustainability Reporting Summit at Mövenpick Ambassador Hotel, executive roundtables, and TSL Academy workshops in Accra.',
    'Media Archives',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp',
    'Delegates gathered at the 1st Africa Global ESG and Sustainability Reporting Summit in Accra',
    '[]'::jsonb,
    10,
    true
  ),

  -- --------------------------------------------------------------------------
  -- CAREERS PAGE
  -- --------------------------------------------------------------------------
  (
    'careers',
    'hero',
    'Careers at TSL Sustainability',
    'Explore published advisory, research, executive education, operational, graduate, and internship roles anchored at our Accra office on a hybrid schedule.',
    'Careers & Practice',
    NULL,
    'View Open Positions',
    '#open-positions',
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp',
    'TSL Sustainability professionals collaborating during an executive session in Accra',
    '[]'::jsonb,
    10,
    true
  ),
  (
    'careers',
    'practice_overview',
    'How Our Practice Works',
    'Our teams operate from Accra across advisory mandates, empirical sustainability research, and executive education delivered through TSL Academy.',
    'Working at TSL Sustainability',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '[
      {
        "title": "Hybrid Working Based in Accra",
        "description": "Positions are anchored at our office in Teshie-Nungua Estates, Accra, combining scheduled in-person collaboration, client engagements, and executive workshops with hybrid flexibility."
      },
      {
        "title": "Multidisciplinary Practice Structure",
        "description": "Advisors, researchers, trainers, and operational specialists work together across IFRS S1 and S2 reporting readiness, greenhouse gas accounting, limited assurance preparation, and institutional governance."
      },
      {
        "title": "Early Careers and Mentorship",
        "description": "Alongside experienced specialist roles, TSL Sustainability operates a structured Graduate Analyst Programme and three-to-six-month internships with direct supervision from senior advisors."
      }
    ]'::jsonb,
    20,
    true
  ),

  -- --------------------------------------------------------------------------
  -- CONTACT PAGE (supplements existing: office_and_verticals)
  -- --------------------------------------------------------------------------
  (
    'contact',
    'hero',
    'Engage TSL Sustainability & TSL Academy',
    'Speak with our Accra advisory and training coordination desk for ESG proposals, corporate cohort nominations, or institutional enquiries.',
    'Contact & Request for Proposal',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v6.webp',
    'Corporate executives exchanging insights at a TSL Sustainability convening in Accra',
    '[]'::jsonb,
    5,
    true
  ),

  -- --------------------------------------------------------------------------
  -- VERIFY CERTIFICATE PAGE
  -- --------------------------------------------------------------------------
  (
    'verify',
    'hero',
    'Verify Certificate Authenticity',
    'Employers, regulators, audit committees, and participants can confirm the authenticity and standing of any certificate issued by TSL Sustainability and TSL Academy.',
    'TSL Academy Registry',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    10,
    true
  ),

  -- --------------------------------------------------------------------------
  -- UNSUBSCRIBE / COMMUNICATION PREFERENCES PAGE
  -- --------------------------------------------------------------------------
  (
    'unsubscribe',
    'hero',
    'Manage Email & SMS Subscriptions',
    'Unsubscribe from TSL Sustainability technical briefings, workshop announcements, or SMS alerts with one click — no account or password required.',
    'Communication Preferences · Ghana Act 843',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '[]'::jsonb,
    10,
    true
  )
ON CONFLICT (page_slug, section_key) DO NOTHING;
