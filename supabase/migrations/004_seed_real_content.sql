-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 004: Authentic TSL Sustainability & TSL Academy Content Seed
-- Source: Verified live audit of tslsustainability.com, preregistration.online/1128,
--         and official Ghana ICAG IFRS S1/S2 regulatory roadmap.
-- Idempotent: Safe to re-run without creating duplicates.
-- ============================================================================

-- ============================================================================
-- 1. SITE SETTINGS (Singleton Configuration Row)
-- ============================================================================

INSERT INTO public.site_settings (
  singleton_key,
  org_name,
  tagline,
  logo_url,
  dark_logo_url,
  primary_email,
  support_phone,
  secondary_phone,
  address,
  social_links,
  nav_items,
  footer_columns,
  seo_defaults,
  maintenance_mode,
  maintenance_title,
  maintenance_message,
  downtime_banner_active,
  downtime_banner_text
)
VALUES (
  'default',
  'TSL Sustainability',
  'Tomorrow''s Prosperity, Today''s Responsibility',
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp',
  'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-logo.webp',
  'info@tslsustainability.com',
  '+233 (0) 535 065 476',
  '+233 (0) 555 551 917',
  'HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana',
  '{
    "youtube": "https://www.youtube.com/channel/UCBFCYxm31dw2EGDFz2QGdAg",
    "website": "https://tslsustainability.com",
    "academy_contact_email": "u.abiba@tslsustainability.com"
  }'::jsonb,
  '[
    {"label": "Home", "path": "/"},
    {"label": "About", "path": "/about"},
    {"label": "Services", "path": "/services"},
    {"label": "ESG Hub", "path": "/esg"},
    {"label": "TSL Academy", "path": "/academy"},
    {"label": "Events", "path": "/events"},
    {"label": "Insights", "path": "/insights"},
    {"label": "Gallery", "path": "/gallery"},
    {"label": "Careers", "path": "/careers"},
    {"label": "Contact", "path": "/contact"}
  ]'::jsonb,
  '[
    {
      "heading": "Advisory & Practice",
      "links": [
        {"label": "ESG Strategy & Advisory", "path": "/services"},
        {"label": "IFRS S1 & S2 Readiness", "path": "/services/esg-sustainability-reporting-ifrs-s1-s2"},
        {"label": "Scope 1 & 2 GHG Accounting", "path": "/services/scope-1-2-ghg-accounting-transparency"},
        {"label": "Limited Assurance (ISSA 5000)", "path": "/services/limited-assurance-audit-readiness"},
        {"label": "ESG Knowledge Hub", "path": "/esg"}
      ]
    },
    {
      "heading": "TSL Academy & Events",
      "links": [
        {"label": "Academy Programmes", "path": "/academy"},
        {"label": "Upcoming Events & Workshops", "path": "/events"},
        {"label": "Verify a Certificate", "path": "/verify"},
        {"label": "Summit & Workshop Gallery", "path": "/gallery"},
        {"label": "Technical Memos & News", "path": "/insights"}
      ]
    },
    {
      "heading": "Institution",
      "links": [
        {"label": "About TSL Sustainability", "path": "/about"},
        {"label": "Careers (24 Open Roles)", "path": "/careers"},
        {"label": "Request Advisory Proposal", "path": "/contact"},
        {"label": "Admin Portal", "path": "/admin"}
      ]
    }
  ]'::jsonb,
  '{
    "default_title": "TSL Sustainability & TSL Academy | ESG Advisory, IFRS S1 & S2 Reporting in Ghana",
    "default_description": "TSL Sustainability and TSL Academy (ISSB Training Partner) deliver ESG advisory, IFRS S1 and S2 sustainability reporting, Scope 1 and 2 GHG accounting, limited assurance readiness, and executive training in Accra, Ghana.",
    "og_image": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/brand/tsl-og-default.webp",
    "locale": "en_GH",
    "twitter_card": "summary_large_image"
  }'::jsonb,
  false,
  'Scheduled Platform Maintenance',
  'TSL Sustainability is completing scheduled systems maintenance. For urgent workshop or advisory enquiries, email info@tslsustainability.com or call +233 (0) 535 065 476.',
  false,
  NULL
)
ON CONFLICT (singleton_key) DO UPDATE SET
  org_name = EXCLUDED.org_name,
  tagline = EXCLUDED.tagline,
  logo_url = EXCLUDED.logo_url,
  dark_logo_url = EXCLUDED.dark_logo_url,
  primary_email = EXCLUDED.primary_email,
  support_phone = EXCLUDED.support_phone,
  secondary_phone = EXCLUDED.secondary_phone,
  address = EXCLUDED.address,
  social_links = EXCLUDED.social_links,
  nav_items = EXCLUDED.nav_items,
  footer_columns = EXCLUDED.footer_columns,
  seo_defaults = EXCLUDED.seo_defaults;

-- ============================================================================
-- 2. CMS SECTIONS (100% CMS-Managed Frontend Pages)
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
  -- HOME PAGE SECTIONS
  (
    'home',
    'hero',
    'Tomorrow''s Prosperity, Today''s Responsibility',
    'ESG strategy, IFRS S1 & S2 sustainability reporting, Scope 1 & 2 greenhouse gas accounting, limited assurance readiness, and ISSB Training Partner executive education across Ghana and Africa.',
    'TSL Sustainability & TSL Academy — ISSB Training Partner',
    'TSL Sustainability partners with boards, finance leaders, regulators, and corporate reporting teams to prepare decision-useful sustainability disclosures ahead of Ghana''s mandatory IFRS S1 and S2 adoption timeline.',
    'Register for IFRS S1 & S2 Workshop',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    'Explore Advisory Services',
    '/services',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp',
    'Delegates and faculty gathered at a TSL Sustainability executive programme in Accra, Ghana',
    '[
      {"label": "Accreditation", "value": "ISSB Training Partner"},
      {"label": "Mandatory SPIE Effective Date", "value": "1 January 2027 (ICAG Roadmap)"},
      {"label": "Delivery Modes", "value": "In-Person, Virtual & Hybrid"},
      {"label": "Headquarters", "value": "Accra, Ghana"}
    ]'::jsonb,
    10,
    true
  ),
  (
    'home',
    'workshop_spotlight',
    'IFRS S1 & S2 Sustainability Reporting for Preparers — 2-Day Intensive Workshop',
    '16–17 December 2026 | Accra (In-Person & Hybrid) | Seasonal Offer: GHS 5,000 (Regular GHS 7,500) | 10% Group Discount for 3+ Delegates',
    'Flagship Upcoming Cohort',
    'Prepare for Ghana''s evolving sustainability disclosure requirements under the Institute of Chartered Accountants, Ghana (ICAG) adoption roadmap. Participants work through practical IFRS S1 and S2 disclosure templates, build a structured first draft of organizational sustainability disclosures, and earn a verifiable TSL Academy Certificate of Participation.',
    'Book Individual or Group Seats',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    'View All Academy Programmes',
    '/academy',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-s1-s2-preparers-banner.webp',
    'TSL Academy IFRS S1 and S2 Sustainability Reporting for Preparers 2-Day Intensive Workshop banner',
    '[
      {"label": "Dates", "value": "16–17 December 2026, 8:30 AM – 4:30 PM GMT"},
      {"label": "Seasonal Rate", "value": "GHS 5,000 per participant (Regular GHS 7,500)"},
      {"label": "Group Rate (3+)", "value": "GHS 4,500 per participant (10% discount)"},
      {"label": "Deliverables", "value": "Practical templates, first draft disclosures & verifiable certificate"}
    ]'::jsonb,
    20,
    true
  ),
  (
    'home',
    'partner_reasons',
    'Why Organizations Partner with TSL Sustainability',
    'Technical depth grounded in ISSB standards, Ghanaian regulatory expectations, and cross-sector implementation experience.',
    'Institutional Practice',
    'From initial board briefings and double materiality diagnostics to Scope 1 and 2 emissions baselines and ISSA 5000 pre-assurance reviews, our practice focuses on audit-ready governance rather than generic sustainability checklists.',
    'Meet Our Leadership Team',
    '/about',
    'Request a Consultation',
    '/contact',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp',
    'TSL Sustainability facilitators engaging corporate executives during a workshop session',
    '[
      {"title": "ISSB Training Partner Alignment", "description": "TSL Academy delivers technical preparation structured directly around IFRS S1 general sustainability disclosures and IFRS S2 climate-related disclosures."},
      {"title": "Ghana Regulatory Grounding", "description": "Advisory methodologies reflect the ICAG phased IFRS S1/S2 adoption roadmap for Significant Public Interest Entities (2027) and Other Mandatory Adopters (2028)."},
      {"title": "End-to-End Implementation", "description": "Practical governance structures, Scope 1 & 2 GHG inventories, evidence registers, and internal controls designed to withstand external limited assurance."},
      {"title": "Multi-Sector Corporate Reach", "description": "Active engagement across banking, extractives, manufacturing, energy, construction, insurance, and public-sector institutions across Ghana."}
    ]'::jsonb,
    30,
    true
  ),
  (
    'home',
    'academy_overview',
    'TSL Academy: Executive Capacity Building for Preparers, Boards & Auditors',
    'Six structured learning formats delivered in person in Accra, live online, and in hybrid corporate cohorts.',
    'TSL Academy — ISSB Training Partner',
    'TSL Academy equips CFOs, finance controllers, ESG managers, internal auditors, risk officers, and company secretaries with practical reporting mechanics, disclosure drafting workshops, technical memos, and verifiable credentials.',
    'Explore TSL Academy',
    '/academy',
    'Verify a Certificate',
    '/verify',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-2.webp',
    'Participants collaborating during a TSL Academy technical workshop in Accra',
    '[
      {"title": "Training Programmes", "description": "Structured multi-day executive curricula tailored to finance, risk, and sustainability teams."},
      {"title": "Hands-On Workshops", "description": "Template-driven clinics where teams draft actual IFRS S1/S2 disclosures and GHG inventories."},
      {"title": "Expert Seminars", "description": "Focused briefings for boards, audit committees, and senior leadership."},
      {"title": "Online Webinars", "description": "Live virtual technical updates on ISSB interpretations, ICAG milestones, and assurance standards."},
      {"title": "Technical Memos", "description": "Practical guidance notes breaking down disclosure mechanics for Ghanaian preparers."},
      {"title": "Research Findings", "description": "Applied studies examining ESG reporting and corporate resilience in developing economies."}
    ]'::jsonb,
    40,
    true
  ),
  (
    'home',
    'summit_showcase',
    'Convening Africa''s ESG & Sustainability Reporting Community',
    'Over 200 delegates from industry, government ministries, financial institutions, and assurance firms at the 1st Africa Global ESG & Sustainability Reporting Summit.',
    'Flagship Convening',
    'Held on 1–2 September 2025 at the Mövenpick Ambassador Hotel in Accra and followed by the March 2026 ESG & Sustainability Roundtable Breakfast Meeting at Labadi Beach Hotel, TSL Sustainability convenings align policymakers, investors, and corporate preparers around practical sustainability reporting.',
    'View Summit Highlights',
    '/events/africa-global-esg-summit-2025',
    'Browse Media Gallery',
    '/gallery',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/panel.webp',
    'Panelists speaking during the 1st Africa Global ESG and Sustainability Reporting Summit at Movenpick Ambassador Hotel Accra',
    '[
      {"label": "Summit Venue", "value": "Mövenpick Ambassador Hotel, Accra (1–2 Sept 2025)"},
      {"label": "Attendance", "value": "200+ Corporate, Regulatory & Institutional Delegates"},
      {"label": "Institutional Partners", "value": "Ministry of Lands & Natural Resources, MESTI, UNGC Ghana, AGI"},
      {"label": "Media Coverage", "value": "Daily Graphic, GBC News, Joy News, Citi FM, Metro TV, GhanaWeb"}
    ]'::jsonb,
    50,
    true
  ),

  -- ABOUT PAGE SECTIONS
  (
    'about',
    'overview',
    'About TSL Sustainability',
    'Advancing credible ESG governance, IFRS S1 & S2 reporting readiness, and executive sustainability education across Ghana and West Africa.',
    'Who We Are',
    'TSL Sustainability Ltd is an Accra-based sustainability advisory and executive training institution committed to "Tomorrow''s Prosperity, Today''s Responsibility." Through our corporate advisory practice and TSL Academy — an ISSB Training Partner — we assist boards, finance executives, auditors, and public institutions in integrating environmental, social, and governance discipline into business models, financial reporting, and capital allocation.',
    'Explore Our Services',
    '/services',
    'Contact Our Office',
    '/contact',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group.webp',
    'TSL Sustainability delegates and leadership group photograph in Accra',
    '[
      {"label": "Headquarters", "value": "HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana"},
      {"label": "Academy Accreditation", "value": "ISSB Training Partner"},
      {"label": "Core Focus", "value": "ESG Advisory, IFRS S1 & S2 Disclosures, Scope 1 & 2 GHG, ISSA 5000 Assurance Readiness"},
      {"label": "Contact Desk", "value": "info@tslsustainability.com | +233 (0) 535 065 476"}
    ]'::jsonb,
    10,
    true
  ),
  (
    'about',
    'team',
    'Leadership & Core Team',
    'Experienced sustainability advisors, event operations leaders, and strategic communications professionals based in Accra.',
    'Our People',
    'Our core team combines applied academic research in emerging-market ESG reporting with corporate training delivery, stakeholder convening, and executive communications.',
    'Work With Us — View 24 Open Roles',
    '/careers',
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp',
    'Dr. Ing. Shelter Lotsu, Founder and CEO of TSL Sustainability',
    '[
      {
        "name": "Dr. Ing. Shelter Lotsu",
        "role": "Founder, CEO & ESG and Sustainability Specialist",
        "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp",
        "bio": "ESG and Sustainability specialist researching the impact of ESG reporting on business sustainability in developing economies. Corporate trainer and strategic advisor guiding boards and executives in integrating ESG into business models, disclosures, and investment strategy."
      },
      {
        "name": "Ms. Abiba Nibalanaa Umar",
        "role": "Executive Assistant",
        "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/abiba.webp",
        "email": "u.abiba@tslsustainability.com",
        "bio": "Leads executive office coordination, client and academy workshop enquiries, participant nominations, and sustainable business advocacy across TSL Sustainability programmes."
      },
      {
        "name": "Ms. Hilda Sowah",
        "role": "Event Manager & Executive Assistant",
        "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/hilda.webp",
        "bio": "Oversees corporate summit and executive workshop execution, venue and delegate logistics, partner coordination, and on-site conference operations."
      },
      {
        "name": "Mr. MacDonald Bubuama",
        "role": "Media & Communications Consultant",
        "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/bubuama.webp",
        "bio": "Brings over 30 years of experience in journalism, development communications, and brand marketing, directing strategic communications, editorial output, and media engagement."
      }
    ]'::jsonb,
    20,
    true
  ),
  (
    'about',
    'partners_and_ecosystem',
    'Institutional Partners, Sponsors & Participating Organizations',
    'Collaborating across public-sector regulators, assurance firms, industry associations, and major Ghanaian enterprises.',
    'Ecosystem & Convening Track Record',
    'Our summits, roundtables, and workshops bring together policy institutions, corporate issuers, development agencies, and media organizations committed to transparent sustainability reporting.',
    'Partner or Sponsor an Event',
    '/contact',
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v2.webp',
    'Institutional banners and exhibition hall at the 1st Africa Global ESG Summit in Accra',
    '[
      {"group": "Institutional & Convening Partners", "organizations": ["Ministry of Lands and Natural Resources", "Ministry of Environment, Science, Technology and Innovation (MESTI)", "UN Global Compact Network Ghana", "Association of Ghana Industries (AGI)", "Mövenpick Ambassador Hotel Accra", "Perception Management International"]},
      {"group": "Summit Sponsors & Technical Contributors", "organizations": ["PwC Ghana", "Rango Construction", "Inogen Alliance", "HPC AG (Germany)", "Tahat Global", "SLB Consulting", "Gibbs West Africa"]},
      {"group": "Participating Corporate & Public Institutions", "organizations": ["VALCO", "Ghana Exim Bank", "Jospong Group", "Zoomlion", "Interplast", "GRIDCo", "KPMG", "Ghana Standards Authority", "UBA Ghana", "Securities and Exchange Commission (SEC)", "Environmental Protection Agency (EPA)", "ICAG"]},
      {"group": "Media Coverage Partners", "organizations": ["Daily Graphic", "GBC News", "Metro TV", "Citi FM", "GhanaWeb", "Joy News"]}
    ]'::jsonb,
    30,
    true
  ),

  -- ESG HUB PAGE SECTIONS (Replaces previously empty /esg page!)
  (
    'esg',
    'overview',
    'ESG & Sustainability Reporting Hub',
    'Authoritative guidance on Environmental, Social, and Governance pillars, Ghana''s ICAG IFRS S1 & S2 roadmap, Scope 1 & 2 GHG inventories, and ISSA 5000 limited assurance.',
    'ESG Knowledge Centre',
    'Environmental, Social, and Governance (ESG) discipline is transitioning from voluntary corporate responsibility narratives to investor-grade financial disclosure. Under the International Sustainability Standards Board (ISSB) framework adopted by the Institute of Chartered Accountants, Ghana (ICAG), entities must disclose material sustainability-related risks and opportunities alongside financial statements.',
    'Explore IFRS S1 & S2 Advisory',
    '/services/esg-sustainability-reporting-ifrs-s1-s2',
    'Join an Academy Workshop',
    '/academy',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/esg.webp',
    'Environmental, Social and Governance corporate framework overview visual',
    '[
      {"pillar": "Environmental (E)", "summary": "Climate-related physical and transition risks, Scope 1 and Scope 2 greenhouse gas emissions inventories, energy efficiency, water stewardship, waste and circular economy management, and land or biodiversity impacts."},
      {"pillar": "Social (S)", "summary": "Workforce occupational health and safety, labour standards, diversity and inclusion, local community engagement, human rights across supply chains, and customer product safety."},
      {"pillar": "Governance (G)", "summary": "Board oversight of sustainability risks and opportunities, audit committee assurance readiness, executive remuneration alignment, ethics and anti-corruption controls, data privacy, and transparent reporting governance."}
    ]'::jsonb,
    10,
    true
  ),
  (
    'esg',
    'ghana_ifrs_roadmap',
    'Ghana ICAG IFRS S1 & S2 Phased Adoption Roadmap',
    'Key regulatory milestones for Ghanaian corporate preparers, banks, insurers, listed issuers, and public interest entities.',
    'Regulatory Compliance Timeline',
    'The Institute of Chartered Accountants, Ghana (ICAG) established a phased adoption framework for IFRS S1 (General Requirements for Disclosure of Sustainability-related Financial Information) and IFRS S2 (Climate-related Disclosures) to align Ghanaian reporting entities with global capital-market expectations.',
    'Register for Preparers Workshop',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    'Request Gap Assessment',
    '/contact',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-3.webp',
    'Finance and sustainability preparers reviewing IFRS S1 and S2 disclosure requirements at a TSL session',
    '[
      {"phase": "2024 – 2026", "status": "Voluntary Early Adoption", "scope": "Preparers build governance structures, materiality frameworks, Scope 1 & 2 GHG data pipelines, and dry-run IFRS S1/S2 disclosures."},
      {"phase": "1 January 2027", "status": "Mandatory for Significant Public Interest Entities (SPIEs)", "scope": "Listed companies, regulated financial institutions, insurers, and significant public interest entities begin mandatory annual reporting under IFRS S1 and IFRS S2 (including Scope 1 & 2 GHG emissions)."},
      {"phase": "1 January 2028", "status": "Mandatory for Other Mandatory Adopters (OMAs)", "scope": "Expanded mandatory compliance across other designated public interest and large regulated entities under ICAG guidelines."},
      {"phase": "Year 2 of Mandatory Adoption Onward", "status": "Mandatory Limited Assurance (ISSA 5000)", "scope": "Independent external limited assurance over sustainability disclosures becomes mandatory, requiring documented internal controls, calculation methodologies, and verifiable audit trails."}
    ]'::jsonb,
    20,
    true
  ),
  (
    'esg',
    'assurance_and_ghg',
    'Scope 1 & 2 GHG Accounting and ISSA 5000 Limited Assurance Readiness',
    'Building defensible data controls before your external auditor arrives.',
    'Technical Readiness',
    'IFRS S2 requires entities to disclose absolute gross Scope 1 (direct emissions from owned or controlled sources such as standby generators, fleet vehicles, and industrial combustion) and Scope 2 (indirect emissions from purchased electricity) greenhouse gas emissions measured in accordance with the GHG Protocol. Because limited assurance under ISSA 5000 requires traceable evidence, organizations must establish boundary definitions, emission factor registers, and sign-off controls early.',
    'Book Scope 1 & 2 Advisory',
    '/services/scope-1-2-ghg-accounting-transparency',
    'Read Technical Memos',
    '/insights',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-15.webp',
    'Technical specialists collaborating on sustainability disclosure tables during an Accra seminar',
    '[
      {"step": "01. Organizational Boundary", "detail": "Establish operational or financial control consolidation boundaries matching the entity''s financial statements."},
      {"step": "02. Activity Data Collection", "detail": "Capture verifiable fuel invoices, generator logs, fleet consumption, and utility electricity bills across all facilities."},
      {"step": "03. Emission Factor Governance", "detail": "Apply documented, auditable GHG Protocol and grid emission factors with version control and review sign-off."},
      {"step": "04. Pre-Assurance Evidence Pack", "detail": "Compile methodology narratives, reconciliation workpapers, and management assertions aligned with ISSA 5000 limited assurance expectations."}
    ]'::jsonb,
    30,
    true
  ),

  -- ACADEMY PAGE SECTIONS
  (
    'academy',
    'hero',
    'TSL Academy — ISSB Training Partner',
    'Practical executive education, IFRS S1 & S2 preparation workshops, GHG accounting clinics, and verifiable professional credentials for African corporate teams.',
    'Capacity Building Arm of TSL Sustainability',
    'TSL Academy bridges the gap between global sustainability standards and practical organizational reporting. Delivered in person in Accra, live online, and in hybrid corporate cohorts, our programmes equip finance, audit, risk, compliance, and sustainability professionals to produce credible disclosures.',
    'View Active Cohort (Dec 16–17, 2026)',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    'Verify an Academy Certificate',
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
    'offerings_and_reasons',
    'Six Learning Formats & Five Reasons Leaders Train With TSL Academy',
    'Designed for CFOs, accountants, internal auditors, ESG leads, company secretaries, and boards preparing for 2027–2028 mandatory compliance.',
    'How We Deliver',
    'Every TSL Academy programme pairs technical standard interpretation with structured drafting exercises so participants leave with usable governance templates, disclosure drafts, and documented calculation workbooks.',
    'Request In-House Corporate Training',
    '/contact',
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-2.webp',
    'Group breakout exercise at a TSL Academy executive workshop',
    '[
      {"title": "ISSB-Aligned Curricula", "description": "Directly structured around IFRS S1 and IFRS S2 disclosure pillars: Governance, Strategy, Risk Management, and Metrics & Targets."},
      {"title": "Practitioner-Led Delivery", "description": "Facilitated by ESG specialists, researchers, and reporting practitioners working with Ghanaian regulators and corporate issuers."},
      {"title": "Drafting-First Methodology", "description": "Delegates complete working materiality matrices, Scope 1 & 2 templates, and draft narrative disclosures during sessions."},
      {"title": "Flexible Corporate Cohorts", "description": "Open-enrolment workshops in Accra alongside virtual clinics and custom in-house board or cross-functional training."},
      {"title": "Verifiable Digital Credentials", "description": "Issued certificates include unique verification codes and QR validation via the TSL public verification portal."}
    ]'::jsonb,
    20,
    true
  ),

  -- CONTACT PAGE SECTIONS
  (
    'contact',
    'office_and_verticals',
    'Engage TSL Sustainability & TSL Academy',
    'Speak with our Accra advisory and training coordination desk for ESG proposals, corporate cohort nominations, or event sponsorship.',
    'Contact & Request for Proposal',
    'Whether your institution is preparing for Ghana''s 1 January 2027 mandatory IFRS S1 and S2 reporting milestone, seeking a Scope 1 and 2 GHG baseline, or nominating a corporate team for TSL Academy, our desk responds promptly.',
    'Submit an Inquiry Below',
    '#inquiry-form',
    'Browse Upcoming Workshops',
    '/events',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v6.webp',
    'Executives networking and exchanging insights at a TSL Sustainability event in Accra',
    '[
      {"label": "Office Address", "value": "HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana"},
      {"label": "General & Advisory Desk", "value": "info@tslsustainability.com"},
      {"label": "Executive Assistant & Nominations", "value": "Ms. Abiba Nibalanaa Umar — u.abiba@tslsustainability.com"},
      {"label": "Telephone", "value": "+233 (0) 535 065 476 / +233 (0) 555 551 917"},
      {"label": "Industry Verticals Served", "value": "Banking, Extractive (Mining / Oil & Gas), Manufacturing, Construction & Infrastructure, Energy, Waste & Circular Economy, Insurance, Retail & Apparel, Medical & Healthcare, Food Service, Travel & Tourism, Communications"}
    ]'::jsonb,
    10,
    true
  )
ON CONFLICT (page_slug, section_key) DO UPDATE SET
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  eyebrow = EXCLUDED.eyebrow,
  body = EXCLUDED.body,
  cta_primary_label = EXCLUDED.cta_primary_label,
  cta_primary_url = EXCLUDED.cta_primary_url,
  cta_secondary_label = EXCLUDED.cta_secondary_label,
  cta_secondary_url = EXCLUDED.cta_secondary_url,
  media_url = EXCLUDED.media_url,
  media_alt = EXCLUDED.media_alt,
  items = EXCLUDED.items,
  sort_order = EXCLUDED.sort_order,
  is_published = EXCLUDED.is_published;

-- ============================================================================
-- 3. SERVICES (All 9 Authentic TSL Sustainability Services)
-- ============================================================================

INSERT INTO public.services (
  slug,
  title,
  category,
  summary,
  description,
  deliverables,
  target_audience,
  standard_framework,
  icon_name,
  cover_image_url,
  sort_order,
  is_featured,
  is_published
)
VALUES
  (
    'esg-strategy-crafting',
    'ESG Strategy Crafting',
    'ESG Advisory',
    'Tailored corporate ESG strategies anchored in board governance, commercial resilience, and measurable long-term value creation.',
    'TSL Sustainability works with boards of directors and executive committees to design enterprise ESG strategies aligned with corporate vision, operational realities in Ghana and Africa, and investor expectations. Rather than treating sustainability as standalone philanthropy, our engagements embed environmental, social, and governance accountability directly into risk frameworks, capital allocation, and executive KPIs.',
    '[
      "Baseline ESG maturity diagnostic and peer benchmarking",
      "Board-approved ESG policy architecture and governance charter",
      "Multi-year strategic roadmap with departmental ownership and KPIs",
      "Integration of sustainability risks into enterprise risk management (ERM)"
    ]'::jsonb,
    'Boards of Directors, CEOs, Chief Strategy Officers, Chief Risk Officers',
    'IFRS S1 / UN Global Compact / Corporate Governance',
    'Compass',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-1.webp',
    10,
    true,
    true
  ),
  (
    'esg-sustainability-reporting-ifrs-s1-s2',
    'ESG & Sustainability Reporting (IFRS S1 & S2 / Materiality)',
    'Sustainability Reporting',
    'Materiality assessments and structured sustainability-related financial disclosure preparation aligned with IFRS S1, IFRS S2, and GRI.',
    'With mandatory IFRS S1 and S2 reporting taking effect in Ghana for Significant Public Interest Entities from 1 January 2027 and Other Mandatory Adopters from 1 January 2028, preparers require disciplined reporting systems. We guide finance and sustainability teams through financial and impact materiality assessments, gap analyses, disclosure drafting, and alignment with annual financial statements.',
    '[
      "IFRS S1 & IFRS S2 readiness gap assessment against ICAG adoption milestones",
      "Structured materiality assessment (financial and double materiality)",
      "Draft sustainability-related financial disclosures across Governance, Strategy, Risk Management, and Metrics & Targets",
      "Reporting calendar, cross-functional data collection protocol, and disclosure review checklists"
    ]'::jsonb,
    'CFOs, Financial Controllers, Listed Entities, Banks, Insurers, SPIEs and OMAs',
    'IFRS S1 / IFRS S2 (ISSB) / GRI / ICAG Roadmap',
    'FileSpreadsheet',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-2.webp',
    20,
    true,
    true
  ),
  (
    'scope-1-2-ghg-accounting-transparency',
    'Scope 1 & Scope 2 GHG Accounting & Transparency Reporting',
    'Climate & Carbon',
    'Defensible Scope 1 direct and Scope 2 purchased-energy greenhouse gas inventories prepared in accordance with the GHG Protocol and IFRS S2.',
    'Accurate greenhouse gas accounting is a cornerstone requirement under IFRS S2 climate-related disclosures. TSL Sustainability helps organizations establish consolidation boundaries, gather verifiable operational activity data from generators, fleets, industrial processes, and grid electricity, apply documented emission factors, and build repeatable emissions registers ready for stakeholder transparency and external review.',
    '[
      "Organizational and operational GHG boundary policy",
      "Scope 1 (direct fuel, fleet, generator, process) and Scope 2 (purchased electricity) inventory workbook",
      "Documented emission factor register and base-year recalculation policy",
      "IFRS S2 climate metrics, targets, and transition narrative inputs"
    ]'::jsonb,
    'Operations Directors, Finance & Sustainability Teams, Manufacturing, Extractives, Energy & Banking Sectors',
    'GHG Protocol Corporate Standard / IFRS S2',
    'CloudFog',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/scope-1-2-ghg-industrial.webp',
    30,
    true,
    true
  ),
  (
    'limited-assurance-audit-readiness',
    'Limited Assurance & Audit Readiness Advisory',
    'Assurance Readiness',
    'Pre-assurance gap diagnostics, internal control design, and audit-trail documentation aligned with ISSA 5000 limited assurance requirements.',
    'Under Ghana''s ICAG adoption trajectory, independent limited assurance becomes mandatory from the second year of required IFRS S1 and S2 reporting. TSL Sustainability prepares reporting entities ahead of external assurance engagements by reviewing calculation integrity, formalizing data governance controls, assembling verifiable evidence folders, and conducting mock assurance walkthroughs with audit committees.',
    '[
      "Pre-assurance readiness diagnostic mapped to ISSA 5000 criteria",
      "Internal controls over sustainability reporting (ICSR) documentation",
      "Centralized audit evidence register and data-lineage reconciliation workpapers",
      "Audit committee briefing pack and dry-run assurance walkthrough"
    ]'::jsonb,
    'Audit Committees, Internal Audit Heads, CFOs, Compliance Officers',
    'ISSA 5000 / ISAE 3000 / IFRS S1 & S2',
    'ShieldCheck',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/issa-5000-assurance-boardroom.webp',
    40,
    true,
    true
  ),
  (
    'stakeholder-collaboration-governance',
    'Stakeholder Collaboration & Governance',
    'ESG Advisory',
    'Structured stakeholder mapping, dialogue protocols, and transparent communication frameworks for investors, regulators, employees, and host communities.',
    'Credible sustainability performance relies on documented engagement with internal and external stakeholders. We design stakeholder engagement plans, host structured dialogue forums, establish grievance and feedback channels, and translate stakeholder priorities directly into governance decisions and materiality disclosures.',
    '[
      "Stakeholder mapping and prioritization matrix",
      "Facilitated stakeholder consultations and executive roundtable coordination",
      "Investor, regulatory, and community ESG communication framework",
      "Stakeholder feedback synthesis documented for governance and materiality reporting"
    ]'::jsonb,
    'Corporate Affairs Directors, Company Secretaries, Host-Community Relations & Public Institutions',
    'AA1000SES / GRI / IFRS S1 Governance',
    'Users',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-9.webp',
    50,
    false,
    true
  ),
  (
    'supply-chain-sustainability',
    'Supply Chain Sustainability',
    'Value Chain',
    'Value-chain ESG risk assessments, supplier codes of conduct, procurement screening, and Scope 3 foundational readiness.',
    'Sustainability exposure frequently concentrates beyond direct operations in upstream suppliers and logistics networks. TSL Sustainability evaluates supplier environmental, labour, safety, and governance risks, establishes practical supplier onboarding questionnaires, and lays the data foundation required for future Scope 3 value-chain disclosures.',
    '[
      "Tier-1 supplier ESG risk heatmap and sector vulnerability review",
      "Supplier sustainability code of conduct and contract clauses",
      "Vendor ESG onboarding and annual self-assessment toolkit",
      "Scope 3 screening assessment and supplier engagement plan"
    ]'::jsonb,
    'Procurement Heads, Supply Chain Directors, Manufacturing, Construction, Retail & Extractives',
    'GHG Protocol Scope 3 / IFRS S2 Value Chain / UNGP',
    'Truck',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/supply-chain-esg-assessment.webp',
    60,
    false,
    true
  ),
  (
    'esg-performance-metrics-data-systems',
    'ESG Performance Metrics & Data Systems',
    'ESG Data & Controls',
    'Measurable ESG KPI architectures, quarterly tracking workflows, and disclosure governance controls across business units.',
    'Reliable reporting starts with consistent operational measurement. We help organizations define industry-relevant ESG metrics, assign data owners across subsidiaries and sites, establish validation rules and sign-off workflows, and configure executive management dashboards that track sustainability performance alongside financial results.',
    '[
      "Enterprise ESG KPI dictionary aligned to SASB industry metrics and IFRS S1/S2",
      "Site-level data collection templates and validation protocols",
      "Executive quarterly ESG monitoring dashboard specification",
      "Data governance RACI matrix and periodic internal review workflow"
    ]'::jsonb,
    'ESG Managers, Financial Reporting Leads, Data & BI Teams, Multi-Site Enterprises',
    'SASB Industry Standards / IFRS S1 Metrics & Targets',
    'BarChart3',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-13.webp',
    70,
    false,
    true
  ),
  (
    'green-finance-counsel',
    'Green Finance Counsel',
    'Sustainable Finance',
    'Sustainable finance alignment, green lending frameworks, ESG credit risk integration, and investor disclosure readiness.',
    'Financial institutions and capital-seeking corporates face increasing sustainability covenants from development finance institutions, commercial lenders, and institutional investors. TSL Sustainability advises banks, insurers, and issuers on ESG risk screening, green finance taxonomy alignment, sustainable lending criteria, and investor-facing ESG documentation.',
    '[
      "ESG credit and portfolio risk screening framework for financial institutions",
      "Green and sustainable financing eligibility and use-of-proceeds framework",
      "DFI and institutional investor ESG due-diligence readiness package",
      "Climate transition risk analysis for corporate borrowers and project sponsors"
    ]'::jsonb,
    'Commercial & Development Banks, Insurers, Fund Managers, Corporate Treasurers',
    'IFRS S2 Financial Sector / ICMA Green Principles / Bank of Ghana Sustainable Banking Principles',
    'Landmark',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/green-finance-accra.webp',
    80,
    true,
    true
  ),
  (
    'corporate-esg-ifrs-training-academy',
    'Corporate ESG & IFRS Training (TSL Academy)',
    'TSL Academy',
    'In-person, virtual, and hybrid executive workshops, in-house corporate cohorts, technical memos, and capacity-building programmes as an ISSB Training Partner.',
    'Through TSL Academy, we deliver structured executive training for boards, finance teams, internal auditors, risk officers, and sustainability practitioners. Programmes combine ISSB technical clarity with hands-on drafting labs and issue QR-verifiable certificates of participation or completion.',
    '[
      "Custom in-house corporate training cohorts (Accra, regional, or live virtual)",
      "Board and audit committee IFRS S1/S2 fiduciary briefings",
      "Hands-on disclosure drafting workbooks and calculation templates",
      "QR-verifiable digital certificates and institutional attendance reporting"
    ]'::jsonb,
    'Corporate Boards, Finance & Audit Teams, HR & Learning Departments, Regulators',
    'ISSB Training Partner / IFRS S1 & S2 / ISSA 5000',
    'GraduationCap',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp',
    90,
    true,
    true
  )
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  summary = EXCLUDED.summary,
  description = EXCLUDED.description,
  deliverables = EXCLUDED.deliverables,
  target_audience = EXCLUDED.target_audience,
  standard_framework = EXCLUDED.standard_framework,
  icon_name = EXCLUDED.icon_name,
  cover_image_url = EXCLUDED.cover_image_url,
  sort_order = EXCLUDED.sort_order,
  is_featured = EXCLUDED.is_featured,
  is_published = EXCLUDED.is_published;

-- ============================================================================
-- 4. ACADEMY PROGRAMS (6 Concrete Programmes across In-Person, Virtual & Hybrid)
-- ============================================================================

INSERT INTO public.academy_programs (
  slug,
  code,
  title,
  subtitle,
  category,
  delivery_mode,
  duration_label,
  target_audience,
  summary,
  overview,
  curriculum,
  learning_outcomes,
  facilitators,
  standard_fee,
  currency,
  cpd_credits,
  cover_image_url,
  is_featured,
  is_published,
  sort_order
)
VALUES
  (
    'ifrs-s1-s2-sustainability-reporting-preparers',
    'TSL-IFRS-101',
    'IFRS S1 & S2 Sustainability Reporting for Preparers — 2-Day Intensive Workshop',
    'ISSB Training Partner Flagship Programme for Ghana Corporate Reporting Teams',
    'IFRS S1 & S2 Reporting',
    'hybrid',
    '2 Days (16 Hours | 8:30 AM – 4:30 PM)',
    'Accountants and Finance Professionals, CFOs and Finance Managers, ESG and Sustainability Professionals, Internal Auditors and Risk Managers, Company Secretaries and Compliance Officers, Business Leaders and Corporate Reporting Teams',
    'Intensive hands-on preparation covering IFRS S1 general sustainability disclosures, IFRS S2 climate-related disclosures, materiality determination, and drafting your organization''s first sustainability disclosure pack.',
    'Designed directly around the ISSB standards and Ghana''s ICAG adoption roadmap, this two-day intensive equips preparers with practical templates, worked disclosure examples, and structured exercises to initiate audit-ready sustainability reporting ahead of mandatory 2027/2028 deadlines.',
    '[
      {"module": "Module 1", "title": "Global ISSB Architecture & Ghana ICAG Adoption Roadmap", "topics": ["IFRS S1 and IFRS S2 structure and connectivity with financial statements", "ICAG phased mandatory milestones (2027 SPIEs, 2028 OMAs)", "Transition reliefs and proportionality mechanisms"]},
      {"module": "Module 2", "title": "IFRS S1 Core Content: Governance, Strategy, Risk Management & Metrics", "topics": ["Identifying sustainability-related risks and opportunities across the value chain", "Financial materiality judgement and SASB industry guidance", "Structuring governance and risk narratives"]},
      {"module": "Module 3", "title": "IFRS S2 Climate-Related Disclosures & GHG Metrics", "topics": ["Physical and transition climate risks and resilience assessment", "Scope 1 and Scope 2 GHG emissions disclosure mechanics", "Industry-based climate metrics and internal targets"]},
      {"module": "Module 4", "title": "Hands-On Disclosure Drafting Lab & Assurance Readiness", "topics": ["Completing practical disclosure templates", "Producing a first draft of organizational sustainability disclosures", "Evidence trails and pre-assurance readiness checklist"]}
    ]'::jsonb,
    '[
      "Understand the core structure and technical requirements of IFRS S1 and IFRS S2",
      "Identify and evaluate material sustainability-related risks and opportunities",
      "Structure climate-related financial disclosures and Scope 1 & 2 GHG reporting inputs",
      "Complete practical disclosure templates and initiate a first organizational disclosure draft",
      "Strengthen reporting controls and pre-assurance readiness ahead of ICAG deadlines"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder, CEO & Lead ESG Specialist, TSL Sustainability", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    7500.00,
    'GHS',
    '16 CPD Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-s1-s2-preparers-banner.webp',
    true,
    true,
    10
  ),
  (
    'scope-1-2-ghg-emissions-accounting-lab',
    'TSL-GHG-201',
    'Scope 1 & Scope 2 GHG Emissions Accounting Lab',
    'Practical Carbon Inventory & Calculation Clinic Aligned with GHG Protocol and IFRS S2',
    'Climate & GHG Accounting',
    'virtual',
    '2 Half-Day Live Clinics (8 Hours)',
    'Sustainability Analysts, Environmental Officers, Finance & Reporting Managers, Facility & Operations Engineers',
    'Hands-on virtual clinic focused on organizational boundaries, fuel and electricity activity data capture, emission factor selection, and auditable Scope 1 & 2 GHG inventory workbooks.',
    'Built specifically for Ghanaian preparers moving from policy awareness to actual carbon accounting. Participants work step-by-step through utility bills, backup diesel generator logs, corporate vehicle fuel records, and grid emission factor sheets to compile defensible Scope 1 and Scope 2 totals for IFRS S2 reporting.',
    '[
      {"module": "Module 1", "title": "GHG Protocol Consolidation Boundaries & Base Year Policy", "topics": ["Operational control vs financial control approaches", "Mapping Ghana corporate emission sources across sites", "Base-year selection and recalculation triggers"]},
      {"module": "Module 2", "title": "Scope 1 Direct Emissions Calculation Lab", "topics": ["Stationary combustion (diesel generators, boilers)", "Mobile combustion (corporate fleet)", "Fugitive refrigerant screening and documentation"]},
      {"module": "Module 3", "title": "Scope 2 Electricity Emissions & Quality Controls", "topics": ["Location-based vs market-based Scope 2 accounting", "Reconciling utility invoices and meter logs", "Building an auditor-ready GHG calculation register"]}
    ]'::jsonb,
    '[
      "Define defensible GHG organizational boundaries aligned with financial consolidation",
      "Compile accurate Scope 1 and Scope 2 emissions inventories from operational records",
      "Document emission factors, assumptions, and uncertainty controls for IFRS S2",
      "Prepare traceable calculation workpapers suitable for external limited assurance"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Lead Facilitator, TSL Sustainability Academy", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    3500.00,
    'GHS',
    '8 CPD Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/scope-1-2-ghg-industrial.webp',
    true,
    true,
    20
  ),
  (
    'limited-assurance-issa-5000-readiness-auditors',
    'TSL-ASR-202',
    'Limited Assurance & ISSA 5000 Readiness for Auditors and Preparers',
    'Internal Controls, Evidence Governance & Assurance Execution Under ISSA 5000',
    'Assurance & Internal Audit',
    'hybrid',
    '2 Days (14 Hours)',
    'Internal Auditors, External Audit Managers, Risk & Compliance Officers, Audit Committee Members, Financial Controllers',
    'Technical training on International Standard on Sustainability Assurance (ISSA) 5000, internal controls over sustainability reporting (ICSR), and audit-trail readiness.',
    'With limited assurance over IFRS S1 and S2 disclosures becoming mandatory from Year 2 under ICAG''s phased adoption plan, internal auditors and preparers must establish rigorous control environments early. This hybrid programme covers assurance scope, suitability of criteria, materiality in assurance, evidence evaluation, and reporting conclusions.',
    '[
      {"module": "Module 1", "title": "ISSA 5000 Framework & Limited vs Reasonable Assurance", "topics": ["Structure of ISSA 5000 and relationship with ISAE 3000", "Understanding limited assurance procedures and work effort", "Ghana regulatory expectations for external sustainability assurance"]},
      {"module": "Module 2", "title": "Internal Controls Over Sustainability Reporting (ICSR)", "topics": ["Mapping data lineage from source records to published narrative", "Segregation of duties, review sign-offs, and spreadsheet controls", "Addressing common estimation and qualitative disclosure risks"]},
      {"module": "Module 3", "title": "Pre-Assurance Walkthroughs & Audit Committee Governance", "topics": ["Building a structured sustainability evidence file", "Responding to assurance practitioner inquiries and analytical tests", "Audit committee oversight questions before sign-off"]}
    ]'::jsonb,
    '[
      "Interpret core requirements of ISSA 5000 for limited assurance engagements",
      "Design and evaluate internal controls over sustainability and GHG data",
      "Assemble complete, traceable evidence packs prior to external assurance",
      "Brief audit committees on assurance readiness gaps and remediation timelines"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Lead ESG & Assurance Readiness Advisor, TSL Sustainability", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    5500.00,
    'GHS',
    '14 CPD Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/issa-5000-assurance-boardroom.webp',
    true,
    true,
    30
  ),
  (
    'board-executive-esg-governance-masterclass',
    'TSL-BRD-301',
    'Board & Executive ESG Governance Masterclass',
    'Fiduciary Oversight, Strategic Integration & Sustainability Disclosure Sign-Off',
    'Board & Executive Governance',
    'in_person',
    '1 Full Day (Executive Roundtable, Accra)',
    'Board Chairs, Non-Executive Directors, CEOs, Managing Directors, Company Secretaries',
    'Focused executive masterclass on board fiduciary oversight of ESG strategy, climate risk governance, IFRS S1/S2 disclosure accountability, and capital-market signalling.',
    'Delivered in an intimate boardroom format in Accra, this executive programme equips directors and C-suite leaders with practical governance frameworks to oversee management''s sustainability transition, evaluate executive ESG KPIs, and discharge statutory disclosure responsibilities with confidence.',
    '[
      {"module": "Session 1", "title": "Board Fiduciary Duty & Global Sustainability Shifts", "topics": ["Investor and regulator expectations in African capital markets", "Governance disclosures required under IFRS S1 and S2", "Allocating sustainability oversight across Board and Audit/Risk Committees"]},
      {"module": "Session 2", "title": "Strategic Resilience, Capital Allocation & Remuneration", "topics": ["Linking ESG metrics to corporate strategy and executive incentives", "Evaluating transition investments and financing covenants", "Key questions directors should ask before approving sustainability reports"]}
    ]'::jsonb,
    '[
      "Define clear board and committee mandates for sustainability oversight",
      "Evaluate management''s IFRS S1/S2 readiness plan and resource allocation",
      "Align executive remuneration and enterprise risk appetite with ESG priorities",
      "Review sustainability disclosures with fiduciary rigour prior to publication"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder & CEO, TSL Sustainability", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    6500.00,
    'GHS',
    '8 Executive Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-2.webp',
    false,
    true,
    40
  ),
  (
    'sustainable-green-finance-alignment',
    'TSL-FIN-203',
    'Sustainable & Green Finance Alignment for Financial Institutions',
    'ESG Credit Risk, Green Lending & Financed Emissions Foundations',
    'Sustainable Finance',
    'virtual',
    '2 Half-Day Live Sessions (8 Hours)',
    'Credit Risk Managers, Relationship Managers, Corporate Bankers, Insurance Underwriters, Investment Analysts',
    'Live online programme examining ESG risk integration in lending and underwriting, sustainable finance frameworks, and climate disclosure expectations for banks and insurers.',
    'Financial institutions sit at the centre of Ghana''s 2027 SPIE IFRS S1/S2 compliance cohort. This virtual programme equips banking, insurance, and investment professionals to integrate ESG criteria into credit appraisal, structure green finance facilities, and prepare for portfolio-level climate risk disclosures.',
    '[
      {"module": "Module 1", "title": "Sustainable Finance Landscape & Regulatory Expectations", "topics": ["Bank of Ghana Sustainable Banking Principles and DFI covenants", "IFRS S2 expectations for commercial banks and insurers", "Green, social, and sustainability-linked finance structures"]},
      {"module": "Module 2", "title": "ESG Credit Appraisal & Portfolio Climate Risk", "topics": ["Sector ESG screening checklists across extractives, energy, manufacturing, and construction", "Borrower transition risk assessment and covenants", "Foundations of financed emissions data collection"]}
    ]'::jsonb,
    '[
      "Integrate ESG and climate risk screening into credit and underwriting workflows",
      "Evaluate green and sustainability-linked financing eligibility criteria",
      "Prepare borrower engagement questions for portfolio climate risk data",
      "Support institutional compliance with IFRS S2 financial-sector disclosures"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Principal Facilitator, TSL Sustainability Academy", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    3800.00,
    'GHS',
    '8 CPD Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/green-finance-accra.webp',
    false,
    true,
    50
  ),
  (
    'supply-chain-esg-risk-due-diligence',
    'TSL-SUP-204',
    'Supply Chain ESG Risk & Due Diligence Workshop',
    'Responsible Procurement, Vendor Standards & Value-Chain Readiness',
    'Supply Chain Sustainability',
    'hybrid',
    '1 Day (7 Hours)',
    'Procurement Managers, Supply Chain Directors, Compliance Officers, Operations & Vendor Risk Leads',
    'Practical hybrid workshop on screening upstream suppliers for environmental, safety, labour, and governance risks while preparing value-chain inputs for IFRS S1/S2.',
    'Modern sustainability standards require organizations to evaluate material risks across their upstream and downstream value chains. Participants learn to deploy pragmatic vendor ESG assessments, embed sustainability clauses into procurement contracts, and build supplier capacity without disrupting operational continuity.',
    '[
      {"module": "Module 1", "title": "Value-Chain ESG Risk Identification", "topics": ["Mapping high-risk procurement categories in Ghana and West Africa", "Connecting value-chain risks to IFRS S1/S2 strategy disclosures", "Occupational safety, labour, environmental, and ethics red flags"]},
      {"module": "Module 2", "title": "Supplier Codes, Onboarding & Corrective Action", "topics": ["Designing proportionate vendor ESG questionnaires", "Embedding sustainability clauses into supplier agreements", "Tracking corrective action plans and preparing for Scope 3 engagement"]}
    ]'::jsonb,
    '[
      "Segment suppliers by ESG materiality and operational exposure",
      "Deploy practical vendor onboarding and annual ESG screening questionnaires",
      "Draft enforceable sustainability provisions for procurement contracts",
      "Build structured value-chain records supporting IFRS S1 and S2 reporting"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Lead Facilitator, TSL Sustainability Academy", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    3200.00,
    'GHS',
    '7 CPD Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/supply-chain-esg-assessment.webp',
    false,
    true,
    60
  )
ON CONFLICT (slug) DO UPDATE SET
  code = EXCLUDED.code,
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  category = EXCLUDED.category,
  delivery_mode = EXCLUDED.delivery_mode,
  duration_label = EXCLUDED.duration_label,
  target_audience = EXCLUDED.target_audience,
  summary = EXCLUDED.summary,
  overview = EXCLUDED.overview,
  curriculum = EXCLUDED.curriculum,
  learning_outcomes = EXCLUDED.learning_outcomes,
  facilitators = EXCLUDED.facilitators,
  standard_fee = EXCLUDED.standard_fee,
  currency = EXCLUDED.currency,
  cpd_credits = EXCLUDED.cpd_credits,
  cover_image_url = EXCLUDED.cover_image_url,
  is_featured = EXCLUDED.is_featured,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order;

-- ============================================================================
-- 5. EVENTS (All 4 Authentic TSL Sustainability Events)
-- ============================================================================

INSERT INTO public.events (
  slug,
  program_id,
  title,
  subtitle,
  category,
  delivery_mode,
  start_date,
  end_date,
  registration_deadline,
  timezone,
  location_name,
  location_address,
  summary,
  description,
  agenda,
  speakers,
  inclusions,
  capacity,
  regular_price,
  early_bird_price,
  early_bird_deadline,
  group_discount_min_qty,
  group_discount_percent,
  currency,
  cover_image_url,
  partner_logos,
  contact_email,
  contact_phones,
  badge_template_id,
  certificate_template_id,
  status,
  is_featured
)
VALUES
  (
    'ifrs-s1-s2-preparers-workshop-dec-2026',
    (SELECT id FROM public.academy_programs WHERE slug = 'ifrs-s1-s2-sustainability-reporting-preparers' LIMIT 1),
    'IFRS S1 & S2 Sustainability Reporting for Preparers — 2-Day Intensive Workshop',
    'Festive Season Special Offer | ISSB Training Partner Executive Cohort',
    'Executive Workshop',
    'hybrid',
    '2026-12-16T08:30:00+00:00',
    '2026-12-17T16:30:00+00:00',
    '2026-12-16T08:00:00+00:00',
    'Africa/Accra',
    'Accra Executive Training Venue (In-Person & Live Hybrid Access)',
    'Accra, Ghana (Venue confirmation and joining instructions issued upon registration)',
    'Prepare for Ghana''s evolving sustainability disclosure requirements and strengthen your organization''s reporting and assurance readiness through two days of template-driven IFRS S1 & S2 preparation.',
    'Delivered by TSL Academy — an ISSB Training Partner — this two-day intensive workshop guides accountants, CFOs, finance managers, ESG professionals, internal auditors, risk managers, company secretaries, and corporate reporting teams through practical IFRS S1 and IFRS S2 preparation ahead of Ghana''s mandatory 1 January 2027 SPIE effective date. Delegates receive practical disclosure templates, build a first draft of organizational sustainability disclosures, and earn a verifiable Certificate of Participation. Regular fee is GHS 7,500; Festive Season Special Rate is GHS 5,000 (save GHS 2,500), with an additional 10% group discount for 3 or more participants from the same institution (GHS 4,500 per delegate).',
    '[
      {"day": "Day 1 — Wednesday, 16 December 2026", "time": "08:30 – 10:30", "session": "Registration, ISSB Architecture & Ghana ICAG Mandatory Adoption Roadmap (2027/2028)"},
      {"day": "Day 1 — Wednesday, 16 December 2026", "time": "11:00 – 13:00", "session": "IFRS S1 Deep Dive: Governance, Strategy, Risk Management & Materiality Identification"},
      {"day": "Day 1 — Wednesday, 16 December 2026", "time": "14:00 – 16:30", "session": "Working Lab: Sustainability Risk & Opportunity Register + Disclosure Template Setup"},
      {"day": "Day 2 — Thursday, 17 December 2026", "time": "08:30 – 11:00", "session": "IFRS S2 Climate-Related Financial Disclosures, Scope 1 & 2 GHG Metrics & Targets"},
      {"day": "Day 2 — Thursday, 17 December 2026", "time": "11:30 – 13:30", "session": "Drafting Lab: Producing Your Organization''s First Draft Sustainability Disclosures"},
      {"day": "Day 2 — Thursday, 17 December 2026", "time": "14:30 – 16:30", "session": "Pre-Assurance Readiness (ISSA 5000), Action Plan Review & Certificate Presentation"}
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder, CEO & ESG and Sustainability Specialist", "organization": "TSL Sustainability", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"},
      {"name": "TSL Academy Technical Faculty", "role": "ISSB Standards & Sustainability Assurance Specialists", "organization": "TSL Sustainability Academy", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp"}
    ]'::jsonb,
    '[
      "Practical IFRS S1 & IFRS S2 disclosure templates and materiality workbooks",
      "Guided preparation of your organization''s first draft of sustainability disclosures",
      "Verifiable TSL Academy Certificate of Participation (QR code validated)",
      "Printed physical delegate badge, training materials, lunch and refreshments (in-person)",
      "Direct online payment receipt / corporate invoice and post-workshop reference pack"
    ]'::jsonb,
    60,
    7500.00,
    5000.00,
    '2026-12-15T23:59:59+00:00',
    3,
    10.00,
    'GHS',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-s1-s2-preparers-banner.webp',
    '[
      {"name": "TSL Academy", "badge": "ISSB Training Partner"},
      {"name": "ICAG Adoption Alignment", "badge": "Ghana IFRS S1 & S2 Roadmap"}
    ]'::jsonb,
    'u.abiba@tslsustainability.com',
    '["+233 (0) 535 065 476", "+233 (0) 555 551 917"]'::jsonb,
    (SELECT id FROM public.badge_templates WHERE is_default = true LIMIT 1),
    (SELECT id FROM public.certificate_templates WHERE is_default = true LIMIT 1),
    'registration_open',
    true
  ),
  (
    'ifrs-scope-1-2-virtual-clinic-jan-2027',
    (SELECT id FROM public.academy_programs WHERE slug = 'scope-1-2-ghg-emissions-accounting-lab' LIMIT 1),
    'IFRS S2 Scope 1 & Scope 2 GHG Reporting Virtual Clinic — Q1 2027 Cohort',
    'Practical Carbon Inventory & Evidence Pack Lab for 2027 Mandatory SPIE Preparers',
    'Virtual Clinic',
    'virtual',
    '2027-01-27T09:00:00+00:00',
    '2027-01-28T13:30:00+00:00',
    '2027-01-25T17:00:00+00:00',
    'Africa/Accra',
    'Live Interactive Online Classroom (Zoom / Microsoft Teams)',
    'Virtual Delivery — Africa/Accra (GMT)',
    'Two live half-day technical clinics designed for Ghanaian Significant Public Interest Entities entering the 1 January 2027 mandatory IFRS S1 & S2 reporting year.',
    'As mandatory IFRS S1 and S2 reporting commences for Ghanaian Significant Public Interest Entities (SPIEs) in January 2027, finance, operations, and ESG teams need audit-ready Scope 1 and Scope 2 greenhouse gas calculation workflows. This live virtual clinic walks participants through boundary setting, generator and fleet fuel data capture, utility electricity factors, and ISSA 5000 evidence-pack structuring.',
    '[
      {"day": "Day 1 — Wednesday, 27 January 2027", "time": "09:00 – 11:00", "session": "IFRS S2 Climate Metrics Mandate, Consolidation Boundaries & Activity Data Mapping"},
      {"day": "Day 1 — Wednesday, 27 January 2027", "time": "11:15 – 13:30", "session": "Live Calculation Lab: Scope 1 Stationary & Mobile Combustion Emissions"},
      {"day": "Day 2 — Thursday, 28 January 2027", "time": "09:00 – 11:00", "session": "Live Calculation Lab: Scope 2 Electricity Accounting & Emission Factor Governance"},
      {"day": "Day 2 — Thursday, 28 January 2027", "time": "11:15 – 13:30", "session": "Building Your Pre-Assurance Evidence Folder & Disclosure Sign-Off Workflow"}
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder, CEO & Lead ESG Specialist", "organization": "TSL Sustainability", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    '[
      "Scope 1 & Scope 2 GHG calculation Excel/workbook templates",
      "Emission factor documentation and audit-trail checklist",
      "Live Q&A with TSL Academy technical facilitators",
      "QR-verifiable TSL Academy Certificate of Completion"
    ]'::jsonb,
    100,
    3500.00,
    2800.00,
    '2027-01-15T23:59:59+00:00',
    3,
    10.00,
    'GHS',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-virtual-executive-clinic.webp',
    '[
      {"name": "TSL Academy", "badge": "ISSB Training Partner"}
    ]'::jsonb,
    'info@tslsustainability.com',
    '["+233 (0) 535 065 476", "+233 (0) 555 551 917"]'::jsonb,
    (SELECT id FROM public.badge_templates WHERE is_default = true LIMIT 1),
    (SELECT id FROM public.certificate_templates WHERE is_default = true LIMIT 1),
    'registration_open',
    true
  ),
  (
    'esg-roundtable-breakfast-march-2026',
    (SELECT id FROM public.academy_programs WHERE slug = 'board-executive-esg-governance-masterclass' LIMIT 1),
    'ESG & Sustainability Roundtable Breakfast Meeting 2026',
    'From Boardroom to Parliament: Driving ESG and Sustainability for Inclusive Development',
    'Executive Roundtable',
    'in_person',
    '2026-03-24T07:00:00+00:00',
    '2026-03-24T13:00:00+00:00',
    '2026-03-20T17:00:00+00:00',
    'Africa/Accra',
    'Labadi Beach Hotel, Accra',
    'No. 1 La Bypass, Labadi, Accra, Ghana',
    'High-level executive roundtable convening board leaders, development partners, financial institutions, regulators, and policymakers under the theme "From Boardroom to Parliament: Driving ESG and Sustainability for Inclusive Development."',
    'Hosted at Labadi Beach Hotel in Accra on 24 March 2026, the ESG & Sustainability Roundtable Breakfast Meeting brought together senior leaders from the United Nations Development Programme (UNDP Ghana), Institute of Chartered Accountants Ghana (ICAG), Ghana Exim Bank, UBA Ghana, UN Global Compact Network Ghana, HPC AG Germany, and Ghanaian corporate governance pioneers to align legislative oversight with corporate ESG execution.',
    '[
      {"day": "Tuesday, 24 March 2026", "time": "07:00 – 08:30", "session": "Executive Breakfast Reception & Stakeholder Networking"},
      {"day": "Tuesday, 24 March 2026", "time": "08:30 – 10:30", "session": "Keynote Addresses: From Boardroom to Parliament — National ESG Governance Priorities"},
      {"day": "Tuesday, 24 March 2026", "time": "10:45 – 13:00", "session": "Executive Panel Dialogue: Banking, Regulatory Adoption & Inclusive Development"}
    ]'::jsonb,
    '[
      {"name": "Mr. Niloy Banerjee", "role": "Resident Representative", "organization": "UNDP Ghana"},
      {"name": "Sir Sam Jonah (MBE)", "role": "Distinguished Business Leader", "organization": "Special Guest of Honour"},
      {"name": "Prof. Nana Ama Klutse", "role": "Climate Scientist & Institutional Leader", "organization": "Environmental Protection Agency (EPA)"},
      {"name": "Mr. Ibrahim Mahama", "role": "Industrialist & Executive Guest", "organization": "Engineers & Planners"},
      {"name": "Mr. Yaw Nsarkoh", "role": "Corporate Governance & Leadership Advisor", "organization": "Guest Speaker"},
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder & CEO", "organization": "TSL Sustainability", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"},
      {"name": "Mr. Osei K. Adjaye-Gyamfi", "role": "Representative", "organization": "Institute of Chartered Accountants, Ghana (ICAG)"},
      {"name": "Mr. Emmanuel Zinsu", "role": "Technical Partner", "organization": "HPC AG (Germany)"},
      {"name": "Dr. Abena N. Asomaning", "role": "Executive Leadership", "organization": "Ghana Exim Bank"},
      {"name": "Mr. Kenneth O. Amponsah", "role": "Executive Leadership", "organization": "UBA Ghana"},
      {"name": "Mr. Tolu Kweku Lacroix", "role": "Executive Director", "organization": "UN Global Compact Network Ghana"}
    ]'::jsonb,
    '[
      "Executive breakfast and curated peer networking",
      "Policy and boardroom roundtable communiqué",
      "Direct dialogue with regulators, DFIs, and financial sector executives"
    ]'::jsonb,
    120,
    0.00,
    NULL,
    NULL,
    3,
    10.00,
    'GHS',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/esg-roundtable.webp',
    '[
      {"name": "UNDP Ghana"},
      {"name": "ICAG"},
      {"name": "UN Global Compact Network Ghana"},
      {"name": "HPC AG Germany"}
    ]'::jsonb,
    'info@tslsustainability.com',
    '["+233 (0) 535 065 476", "+233 (0) 555 551 917"]'::jsonb,
    (SELECT id FROM public.badge_templates WHERE is_default = true LIMIT 1),
    (SELECT id FROM public.certificate_templates WHERE is_default = true LIMIT 1),
    'completed',
    false
  ),
  (
    'africa-global-esg-summit-2025',
    NULL,
    '1st Africa Global ESG & Sustainability Reporting Summit 2025',
    'Flagship Continental Convening — 200+ Corporate, Regulatory & Institutional Delegates',
    'Annual Summit',
    'in_person',
    '2025-09-01T08:00:00+00:00',
    '2025-09-02T17:00:00+00:00',
    '2025-08-29T17:00:00+00:00',
    'Africa/Accra',
    'Mövenpick Ambassador Hotel, Accra',
    'Independence Avenue, Ridge, Accra, Ghana',
    'TSL Sustainability''s landmark two-day summit uniting 200+ participants from ministries, regulators, listed corporates, assurance firms, and global sustainability networks at Mövenpick Ambassador Hotel, Accra.',
    'Held on 1–2 September 2025 at the Mövenpick Ambassador Hotel in Accra, the 1st Africa Global ESG & Sustainability Reporting Summit convened over 200 executives and delegates from VALCO, Ghana Exim Bank, Jospong Group, Zoomlion, Interplast, GRIDCo, KPMG, and Ghana Standards Authority alongside public-sector partners (Ministry of Lands & Natural Resources, MESTI, UN Global Compact Network Ghana, AGI) and sponsors (PwC Ghana, Rango Construction, Inogen Alliance, HPC AG, Tahat Global, SLB Consulting, Gibbs West Africa).',
    '[
      {"day": "Day 1 — Monday, 1 September 2025", "time": "08:00 – 12:30", "session": "Opening Ceremony, Ministerial Addresses & Global Sustainability Reporting Keynotes"},
      {"day": "Day 1 — Monday, 1 September 2025", "time": "14:00 – 17:00", "session": "Plenary Panels: IFRS S1 & S2 Readiness, Energy Transition & Capital Market Disclosure"},
      {"day": "Day 2 — Tuesday, 2 September 2025", "time": "08:30 – 13:00", "session": "Technical Breakout Tracks: Assurance, SBTi, Supply Chain & Green Finance"},
      {"day": "Day 2 — Tuesday, 2 September 2025", "time": "14:00 – 17:00", "session": "Exhibition Showcase, Networking & Summit Closing Communiqué"}
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder & CEO", "organization": "TSL Sustainability", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ceo.webp"},
      {"name": "Hon. John Abdulai Jinapor", "role": "Keynote Speaker", "organization": "Ministry of Energy", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/energy1.webp"},
      {"name": "Ing. Seth Agbeve Mahu", "role": "Energy Transition Speaker", "organization": "Energy Sector Leadership", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/energy2.webp"},
      {"name": "Ms. Ayesha Bedwei Ibe", "role": "Partner & ESG Leader", "organization": "PwC Ghana", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ibe.webp"},
      {"name": "Prof. Nana Ama Klutse", "role": "Speaker", "organization": "Environmental Protection Agency (EPA)", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/nana.webp"},
      {"name": "Prof. Wayne Visser", "role": "Global Sustainability Scholar", "organization": "Keynote Address", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/prof.webp"},
      {"name": "Ms. Angelique Dickson", "role": "President", "organization": "Inogen Alliance (USA)", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ms-ang.webp"},
      {"name": "Prof. Godfred Bokpin", "role": "Professor of Finance", "organization": "University of Ghana", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/prof-g.webp"},
      {"name": "Ms. Kim Schoppink", "role": "Speaker", "organization": "Science Based Targets initiative (SBTi)", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/kim.webp"},
      {"name": "Mr. John Bentum", "role": "Speaker", "organization": "Securities and Exchange Commission (SEC)", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/john.webp"},
      {"name": "Mr. Richard Ansong", "role": "Partner", "organization": "PwC Ghana", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ing.webp"},
      {"name": "Ms. Mina Opoku Agyemang", "role": "Speaker", "organization": "UN Global Compact Network Ghana", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/aba.webp"}
    ]'::jsonb,
    '[
      "Two-day plenary sessions, technical panels, and exhibition floor",
      "Official Summit highlight coverage across Daily Graphic, GBC News, Joy News, Citi FM, Metro TV, and GhanaWeb",
      "Delegate networking and institutional partner showcase"
    ]'::jsonb,
    250,
    0.00,
    NULL,
    NULL,
    3,
    10.00,
    'GHS',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp',
    '[
      {"name": "Ministry of Lands & Natural Resources"},
      {"name": "MESTI"},
      {"name": "UN Global Compact Network Ghana"},
      {"name": "AGI"},
      {"name": "PwC Ghana"},
      {"name": "Inogen Alliance"},
      {"name": "HPC AG"},
      {"name": "Rango Construction"},
      {"name": "Tahat Global"},
      {"name": "SLB Consulting"},
      {"name": "Gibbs West Africa"}
    ]'::jsonb,
    'info@tslsustainability.com',
    '["+233 (0) 535 065 476", "+233 (0) 555 551 917"]'::jsonb,
    (SELECT id FROM public.badge_templates WHERE is_default = true LIMIT 1),
    (SELECT id FROM public.certificate_templates WHERE is_default = true LIMIT 1),
    'completed',
    false
  )
ON CONFLICT (slug) DO UPDATE SET
  program_id = EXCLUDED.program_id,
  title = EXCLUDED.title,
  subtitle = EXCLUDED.subtitle,
  category = EXCLUDED.category,
  delivery_mode = EXCLUDED.delivery_mode,
  start_date = EXCLUDED.start_date,
  end_date = EXCLUDED.end_date,
  registration_deadline = EXCLUDED.registration_deadline,
  location_name = EXCLUDED.location_name,
  location_address = EXCLUDED.location_address,
  summary = EXCLUDED.summary,
  description = EXCLUDED.description,
  agenda = EXCLUDED.agenda,
  speakers = EXCLUDED.speakers,
  inclusions = EXCLUDED.inclusions,
  capacity = EXCLUDED.capacity,
  regular_price = EXCLUDED.regular_price,
  early_bird_price = EXCLUDED.early_bird_price,
  early_bird_deadline = EXCLUDED.early_bird_deadline,
  group_discount_min_qty = EXCLUDED.group_discount_min_qty,
  group_discount_percent = EXCLUDED.group_discount_percent,
  currency = EXCLUDED.currency,
  cover_image_url = EXCLUDED.cover_image_url,
  partner_logos = EXCLUDED.partner_logos,
  contact_email = EXCLUDED.contact_email,
  contact_phones = EXCLUDED.contact_phones,
  badge_template_id = EXCLUDED.badge_template_id,
  certificate_template_id = EXCLUDED.certificate_template_id,
  status = EXCLUDED.status,
  is_featured = EXCLUDED.is_featured;

-- ============================================================================
-- 6. AD CAMPAIGNS (Real-Time Interactive Conversion Campaigns)
-- ============================================================================

INSERT INTO public.ad_campaigns (
  title,
  slug,
  placement,
  headline,
  subheadline,
  body,
  badge_text,
  cta_label,
  cta_url,
  event_id,
  image_url,
  theme_variant,
  countdown_end,
  target_pages,
  priority,
  starts_at,
  ends_at,
  is_active
)
VALUES
  (
    'Dec 2026 IFRS S1 & S2 Workshop Top Announcement Bar',
    'ifrs-dec-2026-announcement-bar',
    'announcement_bar',
    'IFRS S1 & S2 Preparers Workshop (16–17 Dec 2026, Accra): Seasonal Rate GHS 5,000 + 10% Off Groups of 3+',
    'ISSB Training Partner | Save GHS 2,500 off the GHS 7,500 regular fee',
    'Build your first draft of IFRS S1 & S2 sustainability disclosures with practical templates and earn a verifiable TSL Academy certificate.',
    'FESTIVE OFFER',
    'Register Now',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    (SELECT id FROM public.events WHERE slug = 'ifrs-s1-s2-preparers-workshop-dec-2026' LIMIT 1),
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-s1-s2-preparers-banner.webp',
    'urgent',
    '2026-12-16T08:30:00+00:00',
    ARRAY['*'],
    100,
    '2026-12-01T00:00:00+00:00',
    '2026-12-17T17:00:00+00:00',
    true
  ),
  (
    'Dec 2026 IFRS S1 & S2 Workshop Slide-In Enrollment Card',
    'ifrs-dec-2026-slide-in-card',
    'slide_in_card',
    'Final Seats: 2-Day IFRS S1 & S2 Preparers Workshop',
    '16–17 December 2026 • Accra & Hybrid • GHS 5,000 Seasonal Rate',
    'Nominate 3 or more team members and save an extra 10% (GHS 4,500 per delegate). Includes practical disclosure templates, draft preparation, and QR-verified certification.',
    'ISSB TRAINING PARTNER',
    'Reserve Individual / Group Seats',
    '/events/ifrs-s1-s2-preparers-workshop-dec-2026',
    (SELECT id FROM public.events WHERE slug = 'ifrs-s1-s2-preparers-workshop-dec-2026' LIMIT 1),
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/ifrs-s1-s2-preparers-banner.webp',
    'emerald',
    '2026-12-16T08:30:00+00:00',
    ARRAY['/', '/services', '/esg', '/academy', '/insights'],
    90,
    '2026-12-01T00:00:00+00:00',
    '2026-12-17T17:00:00+00:00',
    true
  ),
  (
    '2027 SPIE Scope 1 & 2 Assurance Advisory Banner',
    'spie-2027-assurance-advisory-banner',
    'inline_banner',
    'Preparing for Ghana''s 1 January 2027 Mandatory IFRS S1 & S2 Reporting Date?',
    'Scope 1 & 2 GHG Accounting & ISSA 5000 Limited Assurance Readiness Advisory',
    'TSL Sustainability assists Ghanaian Significant Public Interest Entities (banks, insurers, listed issuers, and major enterprises) with gap assessments, GHG baselines, and pre-assurance evidence trails.',
    'ICAG 2027 READINESS',
    'Request Advisory Diagnostic',
    '/contact?type=assurance',
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/issa-5000-assurance-boardroom.webp',
    'gold',
    '2027-01-01T00:00:00+00:00',
    ARRAY['/', '/esg', '/services', '/insights'],
    70,
    '2026-12-01T00:00:00+00:00',
    NULL,
    true
  )
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  placement = EXCLUDED.placement,
  headline = EXCLUDED.headline,
  subheadline = EXCLUDED.subheadline,
  body = EXCLUDED.body,
  badge_text = EXCLUDED.badge_text,
  cta_label = EXCLUDED.cta_label,
  cta_url = EXCLUDED.cta_url,
  event_id = EXCLUDED.event_id,
  image_url = EXCLUDED.image_url,
  theme_variant = EXCLUDED.theme_variant,
  countdown_end = EXCLUDED.countdown_end,
  target_pages = EXCLUDED.target_pages,
  priority = EXCLUDED.priority,
  starts_at = EXCLUDED.starts_at,
  ends_at = EXCLUDED.ends_at,
  is_active = EXCLUDED.is_active;

-- ============================================================================
-- 7. NEWS ARTICLES & TECHNICAL MEMOS (4 Verified Articles/Memos)
-- ============================================================================

INSERT INTO public.news_articles (
  slug,
  title,
  excerpt,
  body,
  category,
  author_name,
  author_role,
  cover_image_url,
  cover_image_alt,
  tags,
  is_featured,
  is_published,
  published_at,
  seo_title,
  seo_description
)
VALUES
  (
    'first-africa-global-esg-sustainability-reporting-summit-2025-highlights',
    '1st Africa Global ESG & Sustainability Reporting Summit 2025 Highlights',
    'Over 200 delegates from ministries, regulators, assurance firms, and major enterprises gathered at Mövenpick Ambassador Hotel in Accra on 1–2 September 2025 to advance IFRS S1 & S2 reporting across Africa.',
    E'## Convening Public and Private Leadership in Accra\n\nOn 1–2 September 2025, TSL Sustainability convened the **1st Africa Global ESG & Sustainability Reporting Summit** at the Mövenpick Ambassador Hotel in Accra, Ghana. More than 200 delegates participated from corporate issuers, public institutions, assurance firms, and development organizations—including VALCO, Ghana Exim Bank, Jospong Group, Zoomlion, Interplast, GRIDCo, KPMG, and the Ghana Standards Authority.\n\n## Official Summit Video Highlights\n\nWatch the official TSL Sustainability Summit highlight feature on YouTube: https://www.youtube.com/watch?v=95aEOvN9smM\n\n## Institutional Partners, Speakers & Key Themes\n\nInstitutional partners included the Ministry of Lands and Natural Resources, the Ministry of Environment, Science, Technology and Innovation (MESTI), the UN Global Compact Network Ghana, the Association of Ghana Industries (AGI), Mövenpick Ambassador Hotel, and Perception Management International.\n\nKeynote speakers and panelists—including Dr. Ing. Shelter Lotsu (TSL Sustainability), Hon. John Abdulai Jinapor, Ing. Seth Agbeve Mahu, Ms. Ayesha Bedwei Ibe (PwC Ghana), Prof. Nana Ama Klutse (EPA), Prof. Wayne Visser, Ms. Angelique Dickson (Inogen Alliance USA), Prof. Godfred Bokpin (University of Ghana), Ms. Kim Schoppink (SBTi), Mr. John Bentum (SEC), Mr. Richard Ansong (PwC Ghana), and Ms. Mina Opoku Agyemang (UNGC Ghana)—addressed practical corporate transition paths toward IFRS S1 and S2 reporting, credible Scope 1 and 2 GHG measurement, and sustainable finance.\n\n## Sponsors and Media Coverage\n\nThe Summit was sponsored by PwC Ghana, Rango Construction, Inogen Alliance, HPC AG, Tahat Global, SLB Consulting, and Gibbs West Africa, with national media coverage across Daily Graphic, GBC News, Metro TV, Citi FM, GhanaWeb, and Joy News.',
    'Summit Highlights',
    'Mr. MacDonald Bubuama',
    'Media & Communications Consultant, TSL Sustainability',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp',
    'Delegates attending the 1st Africa Global ESG and Sustainability Reporting Summit at Movenpick Ambassador Hotel Accra',
    ARRAY['esg-summit', 'accra', 'ifrs-s1-s2', 'youtube', 'sustainability-reporting'],
    true,
    true,
    '2025-09-10T09:00:00+00:00',
    '1st Africa Global ESG & Sustainability Reporting Summit 2025 Highlights | TSL Sustainability',
    'Recap, speakers, institutional partners, sponsors, and video highlights from TSL Sustainability''s 1st Africa Global ESG Summit at Movenpick Ambassador Hotel, Accra.'
  ),
  (
    'ghana-icag-ifrs-s1-s2-adoption-roadmap-2027-2028-guide',
    'Technical Memo: Navigating Ghana''s ICAG IFRS S1 & S2 Mandatory Adoption Roadmap (2027–2028)',
    'A practical breakdown of ICAG''s phased adoption schedule for Significant Public Interest Entities (1 January 2027) and Other Mandatory Adopters (1 January 2028), and the governance steps boards must complete now.',
    E'## Regulatory Context for Ghanaian Preparers\n\nFollowing the publication of IFRS S1 (General Requirements for Disclosure of Sustainability-related Financial Information) and IFRS S2 (Climate-related Disclosures) by the International Sustainability Standards Board (ISSB), the Institute of Chartered Accountants, Ghana (ICAG) adopted a phased roadmap for Ghanaian reporting entities.\n\n## Key Adoption Milestones\n\n1. **Voluntary Adoption Phase (2024–2026):** Entities establish board sustainability oversight, perform materiality diagnostics, run Scope 1 and Scope 2 greenhouse gas inventory pilots, and test disclosure drafting alongside annual financial reporting.\n2. **Mandatory Effective Date for Significant Public Interest Entities — 1 January 2027:** Listed issuers, regulated banks, insurance institutions, and designated Significant Public Interest Entities (SPIEs) transition to mandatory reporting under IFRS S1 and IFRS S2.\n3. **Mandatory Effective Date for Other Mandatory Adopters — 1 January 2028:** Mandatory sustainability reporting expands to Other Mandatory Adopters (OMAs).\n4. **Mandatory Limited Assurance — Year 2 Onward:** Independent external limited assurance under ISSA 5000 becomes mandatory from the second year of required adoption.\n\n## Immediate Priorities for CFOs and Audit Committees\n\nOrganizations entering the 2027 compliance cycle should confirm governance mandates at board level, connect finance and sustainability reporting calendars, document financial materiality judgements, and train internal preparers through ISSB-aligned workshops such as TSL Academy''s 2-Day Intensive Preparers Workshop.',
    'Technical Memo',
    'Dr. Ing. Shelter Lotsu',
    'Founder, CEO & ESG and Sustainability Specialist',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/news/icag-ifrs-roadmap-briefing.webp',
    'Finance and ESG leaders reviewing IFRS S1 and S2 reporting requirements in Accra',
    ARRAY['ifrs-s1', 'ifrs-s2', 'icag', 'ghana', 'technical-memo', 'spie'],
    true,
    true,
    '2026-11-18T10:00:00+00:00',
    'Ghana ICAG IFRS S1 & S2 Adoption Roadmap (2027–2028) | TSL Sustainability Technical Memo',
    'Verified regulatory roadmap and preparation checklist for Ghanaian SPIEs (1 Jan 2027) and OMAs (1 Jan 2028) adopting IFRS S1 and IFRS S2.'
  ),
  (
    'scope-1-2-ghg-inventory-preparation-ghana-corporates',
    'Technical Memo: Preparing Defensible Scope 1 & Scope 2 GHG Inventories Under IFRS S2',
    'Operational steps for Ghanaian banks, manufacturers, extractives, and service institutions to collect verifiable fuel, generator, and electricity data in line with the GHG Protocol.',
    E'## Why Scope 1 & Scope 2 Data Come First\n\nIFRS S2 mandates disclosure of absolute gross greenhouse gas emissions measured under the GHG Protocol Corporate Standard. While transition reliefs provide temporary flexibility for certain Scope 3 value-chain disclosures during initial adoption, **Scope 1 (direct emissions)** and **Scope 2 (indirect emissions from purchased electricity)** require reliable operational baselines from day one.\n\n## Common Operational Data Sources in Ghana\n\n- **Scope 1 Stationary Combustion:** Standby diesel generators across branch networks, offices, factories, and mines; industrial boilers and kilns.\n- **Scope 1 Mobile Combustion:** Company-owned or operationally controlled vehicle fleets and heavy haulage equipment.\n- **Scope 2 Purchased Electricity:** Grid electricity consumption recorded on ECG, NEDCo, or bulk-supply utility invoices across leased and owned facilities.\n\n## Building an Audit-Ready Emissions Register\n\nPreparers should align organizational boundaries with consolidated financial statements, maintain original fuel receipts and utility invoices in a central repository, record exact emission factor sources and unit conversions, and institute quarterly sign-off reviews by finance and operations leads.',
    'Technical Memo',
    'Dr. Ing. Shelter Lotsu',
    'Founder, CEO & ESG and Sustainability Specialist',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/scope-1-2-ghg-industrial.webp',
    'Technical specialists working on greenhouse gas calculation workbooks',
    ARRAY['scope-1', 'scope-2', 'ghg-protocol', 'ifrs-s2', 'climate-disclosure'],
    false,
    true,
    '2026-11-28T09:00:00+00:00',
    'Preparing Scope 1 & 2 GHG Inventories Under IFRS S2 in Ghana | TSL Sustainability',
    'Practical guidance for Ghanaian corporate preparers on Scope 1 generator/fleet emissions, Scope 2 electricity accounting, and GHG Protocol controls.'
  ),
  (
    'issa-5000-limited-assurance-readiness-checklist',
    'Technical Memo: Preparing Internal Controls for ISSA 5000 Limited Assurance',
    'How audit committees, internal auditors, and sustainability leads can establish verifiable evidence trails well before mandatory Year 2 external sustainability assurance.',
    E'## From Narrative Reporting to Verifiable Evidence\n\nThe International Standard on Sustainability Assurance (ISSA) 5000 establishes a comprehensive global benchmark for independent assurance over sustainability information. Under Ghana''s phased ICAG framework, mandatory limited assurance takes effect from the second year of required IFRS S1 and S2 reporting.\n\n## Four Pillars of Pre-Assurance Readiness\n\n1. **Documented Reporting Criteria:** Clearly record how IFRS S1, IFRS S2, and GHG Protocol definitions were applied, including boundary inclusions, exclusions, and estimation judgements.\n2. **Internal Controls Over Sustainability Reporting (ICSR):** Establish repeatable preparation, independent review, and approval trails comparable to financial close controls.\n3. **Data Lineage & Reconciliation:** Maintain direct links between summarized figures in the sustainability report and underlying source documents (invoices, HR registers, governance minutes, utility statements).\n4. **Dry-Run Walkthroughs:** Engage internal audit or specialist pre-assurance advisors to test evidence completeness before external assurance practitioners begin fieldwork.\n\nTSL Sustainability supports audit committees and preparers with pre-assurance gap diagnostics and ISSA 5000 readiness training through TSL Academy.',
    'Technical Memo',
    'Dr. Ing. Shelter Lotsu',
    'Founder, CEO & ESG and Sustainability Specialist',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/issa-5000-assurance-boardroom.webp',
    'Audit and risk professionals evaluating sustainability reporting evidence controls',
    ARRAY['issa-5000', 'limited-assurance', 'internal-audit', 'governance', 'technical-memo'],
    false,
    true,
    '2026-12-05T09:00:00+00:00',
    'ISSA 5000 Limited Assurance Readiness Checklist | TSL Sustainability',
    'Pre-assurance control design, evidence registers, and audit committee oversight steps for ISSA 5000 sustainability assurance in Ghana.'
  )
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  excerpt = EXCLUDED.excerpt,
  body = EXCLUDED.body,
  category = EXCLUDED.category,
  author_name = EXCLUDED.author_name,
  author_role = EXCLUDED.author_role,
  cover_image_url = EXCLUDED.cover_image_url,
  cover_image_alt = EXCLUDED.cover_image_alt,
  tags = EXCLUDED.tags,
  is_featured = EXCLUDED.is_featured,
  is_published = EXCLUDED.is_published,
  published_at = EXCLUDED.published_at,
  seo_title = EXCLUDED.seo_title,
  seo_description = EXCLUDED.seo_description;

-- ============================================================================
-- 8. GALLERY ALBUMS & MEDIA (3 Albums, 34 Verified Authentic TSL Photo URLs)
-- ============================================================================

INSERT INTO public.gallery_albums (
  slug,
  title,
  description,
  event_date,
  location,
  category,
  cover_image_url,
  is_published,
  sort_order
)
VALUES
  (
    'africa-global-esg-summit-2025-speakers-panels',
    '1st Africa Global ESG Summit 2025 — Speakers & Panels',
    'Keynote addresses, ministerial remarks, and plenary panel sessions at the Mövenpick Ambassador Hotel in Accra (1–2 September 2025).',
    '2025-09-01',
    'Mövenpick Ambassador Hotel, Accra',
    'Summit',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/panel.webp',
    true,
    10
  ),
  (
    'summit-venue-exhibition-networking-2025',
    'Summit Venue, Exhibition & Executive Networking',
    'Conference hall sessions, institutional partner booths, and delegate networking moments from TSL Sustainability convenings in Accra.',
    '2025-09-02',
    'Mövenpick Ambassador Hotel, Accra',
    'Networking',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp',
    true,
    20
  ),
  (
    'tsl-academy-executive-workshops',
    'TSL Academy Executive Workshops & Technical Sessions',
    'Hands-on sustainability reporting clinics, delegate badge sessions, and executive training cohorts facilitated by TSL Academy.',
    '2026-03-19',
    'Accra, Ghana',
    'TSL Academy',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp',
    true,
    30
  )
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  event_date = EXCLUDED.event_date,
  location = EXCLUDED.location,
  category = EXCLUDED.category,
  cover_image_url = EXCLUDED.cover_image_url,
  is_published = EXCLUDED.is_published,
  sort_order = EXCLUDED.sort_order;

-- Idempotently insert 34 verified live tslsustainability.com images with descriptive alt text
DO $$
DECLARE
  v_album_speakers uuid := (SELECT id FROM public.gallery_albums WHERE slug = 'africa-global-esg-summit-2025-speakers-panels');
  v_album_venue uuid := (SELECT id FROM public.gallery_albums WHERE slug = 'summit-venue-exhibition-networking-2025');
  v_album_academy uuid := (SELECT id FROM public.gallery_albums WHERE slug = 'tsl-academy-executive-workshops');
  rec record;
BEGIN
  FOR rec IN
    SELECT * FROM (VALUES
      -- Album 1: Speakers & Panels (13 photos)
      (v_album_speakers, 'Dr. Ing. Shelter Lotsu Keynote', 'Dr. Ing. Shelter Lotsu, Founder & CEO of TSL Sustainability, addressing delegates at the 1st Africa Global ESG Summit.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ceo.webp', 'Dr. Ing. Shelter Lotsu delivering the opening keynote at the 1st Africa Global ESG Summit in Accra', ARRAY['summit','keynote','leadership'], true, 10),
      (v_album_speakers, 'Plenary Panel Dialogue', 'Senior leaders discussing IFRS S1/S2 readiness and sustainable investment across Africa.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/panel.webp', 'Panelists seated on stage during a plenary discussion at the 1st Africa Global ESG Summit', ARRAY['summit','panel'], true, 20),
      (v_album_speakers, 'Hon. John Abdulai Jinapor Address', 'Ministerial perspective on Ghana energy transition and sustainability governance.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/energy1.webp', 'Hon. John Abdulai Jinapor delivering remarks on energy transition at the ESG Summit', ARRAY['summit','energy','policy'], false, 30),
      (v_album_speakers, 'Ing. Seth Agbeve Mahu Presentation', 'Energy sector presentation on clean energy transition and regulatory readiness.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/energy2.webp', 'Ing. Seth Agbeve Mahu presenting on energy transition at Movenpick Ambassador Hotel Accra', ARRAY['summit','energy'], false, 40),
      (v_album_speakers, 'Ms. Ayesha Bedwei Ibe (PwC Ghana)', 'Assurance and corporate ESG reporting insights from PwC Ghana.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ibe.webp', 'Ms. Ayesha Bedwei Ibe of PwC Ghana speaking on ESG reporting and assurance', ARRAY['summit','pwc','assurance'], false, 50),
      (v_album_speakers, 'Prof. Nana Ama Klutse (EPA)', 'Environmental regulation and climate resilience perspective from the EPA.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/nana.webp', 'Prof. Nana Ama Klutse addressing summit delegates on climate policy and environmental governance', ARRAY['summit','epa','climate'], false, 60),
      (v_album_speakers, 'Prof. Wayne Visser Global Keynote', 'Global sustainability scholarship and corporate value creation keynote.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/prof.webp', 'Prof. Wayne Visser delivering a sustainability keynote address at the Summit', ARRAY['summit','keynote'], false, 70),
      (v_album_speakers, 'Ms. Angelique Dickson (Inogen Alliance USA)', 'International ESG consulting and global standards perspective from Inogen Alliance.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ms-ang.webp', 'Ms. Angelique Dickson of Inogen Alliance speaking at the Africa Global ESG Summit', ARRAY['summit','international','inogen'], false, 80),
      (v_album_speakers, 'Prof. Godfred Bokpin (University of Ghana)', 'Sustainable finance and capital-market governance insights.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/prof-g.webp', 'Prof. Godfred Bokpin speaking on finance and ESG capital allocation in Accra', ARRAY['summit','finance'], false, 90),
      (v_album_speakers, 'Ms. Kim Schoppink (SBTi)', 'Science-based emissions targets and corporate net-zero accountability.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/kim.webp', 'Ms. Kim Schoppink of SBTi presenting on science-based climate targets', ARRAY['summit','sbti','climate'], false, 100),
      (v_album_speakers, 'Mr. John Bentum (SEC)', 'Capital market oversight and listed issuer disclosure expectations.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/john.webp', 'Mr. John Bentum of the Securities and Exchange Commission speaking at the ESG Summit', ARRAY['summit','sec','regulation'], false, 110),
      (v_album_speakers, 'Mr. Richard Ansong (PwC Ghana)', 'Technical assurance and IFRS S1/S2 implementation insights.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/ing.webp', 'Mr. Richard Ansong of PwC Ghana addressing delegates on sustainability disclosure controls', ARRAY['summit','pwc','ifrs'], false, 120),
      (v_album_speakers, 'Ms. Mina Opoku Agyemang (UNGC Ghana)', 'UN Global Compact corporate sustainability principles in Ghana.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/aba.webp', 'Ms. Mina Opoku Agyemang representing UN Global Compact Network Ghana on stage', ARRAY['summit','ungc'], false, 130),

      -- Album 2: Venue, Exhibition & Networking (12 photos)
      (v_album_venue, 'Summit Group Photograph — Accra', 'Over 200 corporate executives, regulators, and sustainability specialists at Mövenpick Ambassador Hotel.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group2.webp', 'Full group photograph of delegates at the 1st Africa Global ESG Summit in Accra', ARRAY['summit','delegates','group'], true, 10),
      (v_album_venue, 'Executive Leadership Group Portrait', 'Speakers, sponsors, and institutional partners photographed at the Accra convening.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group.webp', 'Summit speakers and institutional leaders gathered for a formal group portrait', ARRAY['summit','leadership'], true, 20),
      (v_album_venue, 'Main Plenary Auditorium & Partner Branding', 'Plenary stage and sponsor recognition hall at Mövenpick Ambassador Hotel.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v2.webp', 'Main conference auditorium with TSL Sustainability and institutional partner branding', ARRAY['venue','plenary'], false, 30),
      (v_album_venue, 'Delegate Registration & Conference Hall', 'Attendees seated for morning sustainability reporting keynote sessions.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v3.webp', 'Corporate delegates seated inside the plenary hall during the Accra ESG Summit', ARRAY['venue','delegates'], false, 40),
      (v_album_venue, 'Exhibition & Institutional Partner Showcase', 'Sponsor and partner exhibition booths engaging summit participants.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v4.webp', 'Institutional partner exhibition showcase inside the summit foyer', ARRAY['venue','exhibition'], false, 50),
      (v_album_venue, 'Executive Break & Stakeholder Dialogue', 'Delegates discussing ESG reporting implementation during conference networking.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v6.webp', 'Corporate executives conversing during the ESG Summit networking break', ARRAY['networking','delegates'], false, 60),
      (v_album_venue, 'Cross-Sector Networking — Financial & Industrial Leaders', 'Participants from banking, manufacturing, and regulatory institutions connecting in Accra.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/network1.webp', 'Summit delegates wearing conference lanyards networking between plenary sessions', ARRAY['networking','lanyards'], false, 70),
      (v_album_venue, 'Public-Private Dialogue in the Foyer', 'Representatives from public agencies and private enterprises exchanging insights.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/network2.webp', 'Public and private sector attendees networking in the hotel foyer', ARRAY['networking'], false, 80),
      (v_album_venue, 'Delegate Conversations & Media Interviews', 'Stakeholder engagements and press interviews at the summit.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/network3.webp', 'Delegates engaged in discussion during the Africa Global ESG Summit networking session', ARRAY['networking','media'], false, 90),
      (v_album_venue, 'Assurance & Advisory Peer Exchange', 'Finance and sustainability practitioners comparing IFRS S1/S2 readiness workflows.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/network4.webp', 'Finance and sustainability professionals exchanging cards at the summit', ARRAY['networking','ifrs'], false, 100),
      (v_album_venue, 'Institutional Partner Engagement', 'Partners and sponsors collaborating across exhibition spaces.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/network6.webp', 'Summit partners and delegates posing during a networking session', ARRAY['networking','partners'], false, 110),
      (v_album_venue, 'Closing Networking Reception', 'Delegates concluding two days of sustainability dialogue in Accra.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/network10.webp', 'Participants mingling at the closing reception of the 1st Africa Global ESG Summit', ARRAY['networking','reception'], false, 120),

      -- Album 3: TSL Academy Executive Workshops (9 photos)
      (v_album_academy, 'TSL Academy Interactive Facilitation', 'Facilitator guiding corporate reporting leaders through ESG disclosure frameworks.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp', 'TSL Academy facilitator leading an executive sustainability training workshop', ARRAY['academy','workshop','training'], true, 10),
      (v_album_academy, 'Executive Case Study & Group Drafting', 'Workshop participants collaborating on materiality and sustainability disclosure templates.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-2.webp', 'Corporate participants working together on sustainability case studies during a TSL Academy workshop', ARRAY['academy','workshop','templates'], true, 20),
      (v_album_academy, 'IFRS S1 & S2 Technical Clinic Session', 'Delegates reviewing IFRS S1 and S2 reporting standards in an interactive classroom setting.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-3.webp', 'Finance and ESG managers participating in a TSL Academy technical seminar in Accra', ARRAY['academy','ifrs-s1-s2'], true, 30),
      (v_album_academy, 'Corporate ESG Strategy Briefing', 'Executive session focusing on board governance and ESG integration.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-1.webp', 'Executives attending a TSL Sustainability strategy briefing in Accra', ARRAY['academy','governance'], false, 40),
      (v_album_academy, 'Disclosure Governance Tabletop Exercise', 'Cross-functional teams mapping internal controls and reporting owners.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-2.webp', 'Workshop delegates reviewing corporate sustainability reporting frameworks at their tables', ARRAY['academy','reporting'], false, 50),
      (v_album_academy, 'Climate & GHG Accounting Discussion', 'Practitioners examining Scope 1 and Scope 2 emissions calculation methodologies.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-3.webp', 'Participants discussing climate-related disclosures and emissions baselines during training', ARRAY['academy','ghg'], false, 60),
      (v_album_academy, 'Pre-Assurance & Risk Management Lab', 'Internal auditors and risk officers reviewing assurance evidence requirements.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-8.webp', 'Risk and audit professionals engaged in an interactive TSL Academy session', ARRAY['academy','assurance'], false, 70),
      (v_album_academy, 'Executive Q&A and Peer Feedback', 'Delegates sharing industry implementation lessons across banking and manufacturing.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-15.webp', 'Delegate asking a technical question during a TSL Academy executive workshop', ARRAY['academy','qa'], false, 80),
      (v_album_academy, 'ESG Roundtable Breakfast — Labadi Beach Hotel', 'Official programme poster for the March 2026 ESG & Sustainability Roundtable Breakfast Meeting.', 'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/esg-roundtable.webp', 'Official programme flyer for the 24 March 2026 ESG and Sustainability Roundtable Breakfast Meeting at Labadi Beach Hotel', ARRAY['roundtable','accra','flyer'], false, 90)
    ) AS t(album_id, title, caption, image_url, alt_text, tags, is_featured, sort_order)
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.gallery_media gm
      WHERE gm.album_id = rec.album_id AND gm.image_url = rec.image_url
    ) THEN
      INSERT INTO public.gallery_media (
        album_id, title, caption, image_url, alt_text, tags, is_featured, sort_order
      )
      VALUES (
        rec.album_id, rec.title, rec.caption, rec.image_url, rec.alt_text, rec.tags, rec.is_featured, rec.sort_order
      );
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 9. CAREER OPENINGS (All 24 Authentic Roles from tslsustainability.com/careers)
-- ============================================================================

INSERT INTO public.career_openings (
  slug,
  title,
  department,
  location,
  employment_type,
  summary,
  description,
  requirements,
  deadline,
  is_published
)
VALUES
  ('head-of-esg-advisory', 'Head of ESG Advisory', 'Advisory', 'Accra, Ghana (Hybrid)', 'Full-time', 'Lead TSL Sustainability''s corporate ESG advisory practice across IFRS S1/S2 readiness, materiality, assurance preparation, and executive client delivery.', 'Direct multidisciplinary ESG consulting engagements for Ghanaian and West African clients, oversee technical quality assurance on sustainability reporting deliverables, mentor senior analysts, and represent TSL Sustainability at board and regulatory briefings.', '["10+ years in ESG advisory, sustainability reporting, management consulting, or corporate finance", "Deep technical fluency in IFRS S1/S2 (ISSB), GRI, GHG Protocol, and ISSA 5000", "Proven track record leading executive engagements and managing consulting teams"]'::jsonb, '2027-03-31', true),
  ('climate-sustainable-finance-lead', 'Climate & Sustainable Finance Lead', 'Advisory', 'Accra, Ghana (Hybrid)', 'Full-time', 'Advise banks, insurers, and corporate issuers on sustainable finance frameworks, ESG credit risk, and IFRS S2 climate disclosures.', 'Lead sustainable banking and green finance advisory mandates, develop portfolio climate risk screening tools, support DFI ESG due diligence, and contribute technical content to TSL Academy programmes.', '["7+ years in sustainable finance, credit risk, banking, or climate advisory", "Familiarity with Bank of Ghana Sustainable Banking Principles, ICMA Green Bond Principles, and IFRS S2", "Strong financial modelling and executive presentation capabilities"]'::jsonb, '2027-03-31', true),
  ('training-capacity-building-manager', 'Training & Capacity Building Manager', 'TSL Academy', 'Accra, Ghana (Hybrid)', 'Full-time', 'Manage TSL Academy''s executive training calendar, ISSB-aligned curricula, corporate cohorts, and faculty coordination.', 'Oversee curriculum design, facilitator scheduling, delegate learning outcomes, CPD alignment, and quality control across TSL Academy''s in-person, virtual, and hybrid programmes.', '["6+ years in executive education, professional training management, or corporate L&D", "Knowledge of IFRS, accounting, ESG, or corporate governance training markets in Ghana", "Strong programme coordination and stakeholder communication skills"]'::jsonb, '2027-03-31', true),
  ('senior-esg-analyst-extractives', 'Senior ESG Analyst (Extractives)', 'Advisory', 'Accra, Ghana (Hybrid)', 'Full-time', 'Deliver ESG strategy, environmental risk, community governance, and IFRS S1/S2 reporting engagements for mining, oil, and gas clients.', 'Conduct sector-specific materiality assessments, Scope 1 & 2 emissions diagnostics, host-community governance reviews, and disclosure drafting for extractive-sector institutions.', '["5+ years in ESG analysis, environmental management, or sustainability consulting in mining or oil & gas", "Working knowledge of SASB Extractives standards, IFRS S1/S2, and IFC Performance Standards", "Strong analytical writing and client-facing delivery skills"]'::jsonb, '2027-03-31', true),
  ('senior-esg-analyst-manufacturing', 'Senior ESG Analyst (Manufacturing)', 'Advisory', 'Accra, Ghana (Hybrid)', 'Full-time', 'Support industrial and manufacturing enterprises on energy efficiency, Scope 1 & 2 GHG accounting, supply chain standards, and ESG reporting.', 'Execute site-level sustainability diagnostics, operational emissions baselines, occupational safety and circular-economy assessments, and structured IFRS S1/S2 disclosure preparation for manufacturing clients.', '["5+ years in industrial sustainability, manufacturing ESG, or environmental engineering", "Hands-on experience with GHG Protocol Scope 1 & 2 accounting and GRI/ISSB reporting", "Ability to translate factory and utility records into audit-ready KPI registers"]'::jsonb, '2027-03-31', true),
  ('senior-esg-analyst-banking', 'Senior ESG Analyst (Banking)', 'Advisory', 'Accra, Ghana (Hybrid)', 'Full-time', 'Advise commercial banks, development finance institutions, and insurers on IFRS S1/S2 implementation and ESG risk governance.', 'Prepare SPIE compliance gap assessments, assist credit teams with environmental and social risk management (ESRM), and draft sustainability-related financial disclosures for financial-sector clients.', '["5+ years in banking risk, financial reporting, or ESG consulting for financial services", "Understanding of IFRS S1/S2, ICAG 2027 SPIE milestones, and sustainable banking principles", "Strong technical documentation and cross-functional facilitation skills"]'::jsonb, '2027-03-31', true),
  ('esg-data-reporting-analyst-gri-issb', 'ESG Data & Reporting Analyst (GRI/ISSB)', 'Advisory', 'Accra, Ghana (Hybrid)', 'Full-time', 'Build ESG KPI databases, materiality workbooks, and structured GRI and IFRS S1/S2 disclosure tables for corporate reporting teams.', 'Maintain client data-collection templates, validate quantitative environmental and social indicators, prepare audit-trail evidence logs, and support sustainability report production.', '["3+ years in ESG data analysis, financial reporting, or sustainability metrics management", "Proficiency in GRI Standards, IFRS S1/S2 metrics, Excel modelling, and BI dashboards", "High attention to data integrity and reconciliation controls"]'::jsonb, '2027-03-31', true),
  ('climate-risk-ghg-specialist', 'Climate Risk & GHG Specialist', 'Advisory', 'Accra, Ghana (Hybrid)', 'Full-time', 'Lead Scope 1, Scope 2, and foundational Scope 3 greenhouse gas inventories and physical/transition climate risk assessments.', 'Develop GHG Protocol-aligned carbon inventories, maintain emission factor registers, perform climate scenario screenings under IFRS S2, and co-facilitate TSL Academy GHG accounting labs.', '["4+ years in greenhouse gas accounting, climate risk analysis, or carbon advisory", "Demonstrated expertise in GHG Protocol Corporate Standard and IFRS S2 climate disclosures", "Strong quantitative modelling and technical memo writing skills"]'::jsonb, '2027-03-31', true),
  ('sustainability-research-associate', 'Sustainability Research Associate', 'Research', 'Accra, Ghana (Hybrid)', 'Full-time', 'Produce authoritative technical memos, regulatory policy trackers, and empirical ESG research focused on Ghana and developing economies.', 'Monitor ISSB, ICAG, SEC, Bank of Ghana, and continental ESG regulatory updates, author technical briefs for TSL Academy, and support empirical sustainability research publications.', '["Master''s degree or equivalent research experience in Sustainability, Economics, Finance, or Public Policy", "Demonstrated technical writing and primary/secondary research rigour", "Familiarity with corporate ESG disclosures in African capital markets"]'::jsonb, '2027-03-31', true),
  ('partnerships-events-manager', 'Partnerships & Events Manager', 'Events & Communications', 'Accra, Ghana (Hybrid)', 'Full-time', 'Plan and deliver TSL Sustainability summits, executive roundtables, academy workshops, and institutional sponsorship partnerships.', 'Manage event logistics, sponsor acquisition and fulfilment, speaker coordination, delegate registration operations, physical badge/check-in execution, and post-event reporting.', '["5+ years managing corporate conferences, executive workshops, and institutional sponsorships", "Strong network across corporate Ghana, hotel venues, and industry associations", "Proven budget control and end-to-end event operations leadership"]'::jsonb, '2027-03-31', true),
  ('communications-media-lead', 'Communications & Media Lead', 'Events & Communications', 'Accra, Ghana (Hybrid)', 'Full-time', 'Direct editorial communications, press relations, digital campaigns, and institutional brand voice for TSL Sustainability and TSL Academy.', 'Manage media partnerships, author press releases and summit coverage, coordinate workshop promotional campaigns across email, SMS, and web channels, and safeguard brand standards.', '["5+ years in corporate communications, journalism, PR, or B2B content strategy", "Strong editorial judgement for executive, regulatory, and boardroom audiences", "Experience running integrated event and training awareness campaigns"]'::jsonb, '2027-03-31', true),
  ('business-development-manager', 'Business Development Manager', 'Commercial', 'Accra, Ghana (Hybrid)', 'Full-time', 'Expand corporate advisory mandates, institutional academy cohorts, and multi-year ESG partnerships across Ghana and West Africa.', 'Build and manage an enterprise sales pipeline across banking, extractives, manufacturing, and public institutions, lead executive discovery meetings, and coordinate commercial proposals.', '["5+ years in B2B professional services, consulting, or corporate training business development", "Demonstrated success closing corporate advisory or institutional training contracts", "Strong executive relationship management and CRM discipline"]'::jsonb, '2027-03-31', true),
  ('grants-proposal-writer', 'Grants & Proposal Writer', 'Commercial', 'Accra, Ghana (Hybrid)', 'Full-time', 'Author competitive technical proposals, institutional RFPs, and donor/DFI grant submissions for sustainability and capacity-building initiatives.', 'Translate complex ESG advisory scopes and TSL Academy programme designs into structured, compliant technical and financial submissions for corporates, multilateral agencies, and foundations.', '["4+ years writing consulting RFPs, DFI technical proposals, or institutional grant applications", "Ability to structure clear methodologies, logical frameworks, and workplans", "Precision with compliance checklists and submission deadlines"]'::jsonb, '2027-03-31', true),
  ('project-manager-pmo', 'Project Manager / PMO', 'Operations', 'Accra, Ghana (Hybrid)', 'Full-time', 'Coordinate delivery timelines, client milestones, resource allocation, and governance tracking across concurrent advisory and academy engagements.', 'Establish standardized PMO tracking, monitor deliverable quality and schedule adherence, facilitate client steering meetings, and manage risk registers across projects.', '["5+ years in consulting project management or PMO governance (PMP/PRINCE2 an advantage)", "Experience managing multi-stakeholder advisory or institutional delivery engagements", "Strong reporting, scheduling, and cross-team coordination discipline"]'::jsonb, '2027-03-31', true),
  ('monitoring-evaluation-learning-officer', 'Monitoring, Evaluation & Learning (MEL) Officer', 'Research', 'Accra, Ghana (Hybrid)', 'Full-time', 'Design and manage outcome measurement frameworks for TSL Academy capacity-building cohorts and donor-supported sustainability initiatives.', 'Track participant learning outcomes, post-training institutional adoption, workshop evaluation metrics, and donor MEL reporting requirements.', '["3+ years in MEL, impact evaluation, or programme analytics", "Proficiency in survey design, indicator frameworks, and quantitative/qualitative reporting", "Strong analytical documentation skills"]'::jsonb, '2027-03-31', true),
  ('finance-accounts-officer', 'Finance & Accounts Officer', 'Operations', 'Accra, Ghana (Hybrid)', 'Full-time', 'Manage corporate invoicing, workshop payment reconciliation, accounts payable/receivable, tax compliance, and monthly management reporting.', 'Reconcile Paystack/bank transfer workshop receipts, issue corporate invoices and WHT documentation, maintain accounting records, and support annual audits.', '["Bachelor''s degree in Accounting/Finance; ICAG/ACCA part-qualified or qualified", "3+ years in corporate accounting, invoicing, and Ghana statutory tax compliance (GRA/WHT/VAT)", "High accuracy with financial reconciliation and ERP/accounting tools"]'::jsonb, '2027-03-31', true),
  ('hr-talent-officer', 'HR & Talent Officer', 'Operations', 'Accra, Ghana (Hybrid)', 'Full-time', 'Lead recruitment, onboarding, performance management, faculty contracting, and staff welfare across TSL Sustainability.', 'Coordinate end-to-end hiring pipelines, maintain HR policies compliant with Ghana Labour Act requirements, manage consultant onboarding, and support learning and development.', '["3+ years in human resources, talent acquisition, and HR operations", "Sound knowledge of Ghana labour legislation and consulting talent recruitment", "Strong confidentiality, organizational, and interpersonal judgement"]'::jsonb, '2027-03-31', true),
  ('legal-compliance-officer', 'Legal & Compliance Officer', 'Operations', 'Accra, Ghana (Hybrid)', 'Full-time', 'Oversee client engagement agreements, NDA/IP governance, data protection compliance (Ghana Act 843), and institutional regulatory filings.', 'Draft and review advisory contracts, sponsor agreements, facilitator terms, and privacy policies while ensuring compliance with the Ghana Data Protection Act, 2012 (Act 843).', '["LLB and qualified legal practitioner or corporate compliance specialist", "3+ years in commercial contracts, corporate governance, or regulatory compliance in Ghana", "Working knowledge of data protection and professional services contracting"]'::jsonb, '2027-03-31', true),
  ('operations-admin-officer', 'Operations & Admin Officer', 'Operations', 'Accra, Ghana (Hybrid)', 'Full-time', 'Maintain Accra office operations, vendor procurement, training logistics supplies, and day-to-day administrative coordination.', 'Coordinate office facilities at Teshie-Nungua Estates, manage vendor procurement for workshops and printing, maintain asset registers, and support executive operations.', '["3+ years in office administration, logistics, or corporate operations", "Strong vendor negotiation, scheduling, and record-keeping discipline", "Proactive problem-solving in a fast-paced consulting environment"]'::jsonb, '2027-03-31', true),
  ('executive-assistant-to-ceo', 'Executive Assistant to CEO', 'Operations', 'Accra, Ghana (Hybrid)', 'Full-time', 'Provide high-trust executive scheduling, stakeholder correspondence, board briefing preparation, and priority coordination for the CEO.', 'Manage executive calendar and travel, prepare meeting packs and minutes, liaise with VIP speakers, institutional partners, and corporate clients, and track action items to completion.', '["4+ years supporting C-suite executives or managing partners", "Impeccable written and verbal communication with senior corporate and public stakeholders", "High discretion, accuracy, and multi-tasking reliability"]'::jsonb, '2027-03-31', true),
  ('web-digital-systems-officer', 'Web & Digital Systems Officer', 'Digital & Brand', 'Accra, Ghana (Hybrid)', 'Full-time', 'Administer TSL Sustainability''s CMS, event registration platform, QR attendance workflows, CRM campaigns, and web analytics.', 'Maintain CMS content updates, configure event registration forms, monitor email/SMS deliverability and SEO performance, and coordinate technical enhancements.', '["3+ years managing modern web CMS platforms, analytics, and digital operations", "Working familiarity with SEO, email/SMS automation, and web accessibility standards", "Detail-oriented troubleshooting and digital security awareness"]'::jsonb, '2027-03-31', true),
  ('graphic-brand-designer', 'Graphic/Brand Designer', 'Digital & Brand', 'Accra, Ghana (Hybrid)', 'Full-time', 'Design institutional reports, executive workshop flyers, badge/certificate layouts, slide decks, and digital campaign visuals.', 'Maintain cohesive visual identity across TSL Sustainability and TSL Academy publications, sustainability reports, event signage, social media graphics, and print collateral.', '["3+ years in corporate graphic design, editorial layout, and brand systems", "Proficiency in Adobe Creative Suite and Figma for both print and digital formats", "Portfolio demonstrating clean, executive-grade publication and event collateral"]'::jsonb, '2027-03-31', true),
  ('graduate-analyst-programme', 'Graduate Analyst Programme (3 Positions)', 'Early Careers', 'Accra, Ghana (Hybrid)', 'Full-time', 'Structured 12-month analyst track across ESG advisory, IFRS S1/S2 research, GHG data analysis, and TSL Academy delivery (3 openings).', 'Rotate across sustainability reporting, emissions data analysis, and academy research engagements under senior advisor mentorship to build a career in ESG consulting.', '["First or Second Class Upper degree in Accounting, Finance, Environmental Science, Engineering, Economics, or Data Analytics", "Completion of National Service with strong analytical and writing foundations", "Genuine commitment to sustainability reporting and professional growth"]'::jsonb, '2027-03-31', true),
  ('sustainability-interns-3-6-months', 'Interns (3–6 Months)', 'Early Careers', 'Accra, Ghana (Hybrid)', 'Internship', 'Hands-on 3 to 6 month internship supporting ESG research, TSL Academy workshop coordination, media documentation, and data administration.', 'Gain practical exposure to IFRS S1/S2 training delivery, corporate sustainability research, event logistics, and stakeholder communications in Accra.', '["Current final-year undergraduate, recent graduate, or postgraduate student in a relevant discipline", "Proficiency in Microsoft Office / Google Workspace and structured writing", "Availability for 3 to 6 months in a hybrid Accra schedule"]'::jsonb, '2027-06-30', true)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  department = EXCLUDED.department,
  location = EXCLUDED.location,
  employment_type = EXCLUDED.employment_type,
  summary = EXCLUDED.summary,
  description = EXCLUDED.description,
  requirements = EXCLUDED.requirements,
  deadline = EXCLUDED.deadline,
  is_published = EXCLUDED.is_published;

-- ============================================================================
-- 10. SAMPLE VERIFIABLE CERTIFICATE & CRM SEED CONTACTS (Marked Clearly)
-- ============================================================================

INSERT INTO public.issued_certificates (
  certificate_code,
  event_id,
  program_id,
  template_id,
  recipient_name,
  recipient_email,
  organization,
  program_title,
  completion_date,
  issue_date,
  status,
  rendered_metadata
)
VALUES (
  'TSL-CERT-2026-IFRS-0001',
  (SELECT id FROM public.events WHERE slug = 'ifrs-s1-s2-preparers-workshop-dec-2026' LIMIT 1),
  (SELECT id FROM public.academy_programs WHERE slug = 'ifrs-s1-s2-sustainability-reporting-preparers' LIMIT 1),
  (SELECT id FROM public.certificate_templates WHERE is_default = true LIMIT 1),
  'TSL Academy Verification Sample Holder',
  'verification-sample@tslsustainability.com',
  'TSL Sustainability Academy (Verification Portal Sample)',
  'IFRS S1 & S2 Sustainability Reporting for Preparers — 2-Day Intensive Workshop',
  '2026-12-17',
  '2026-12-17',
  'valid',
  '{
    "cpd_credits": "16 CPD Hours",
    "accreditation": "ISSB Training Partner",
    "delivery_mode": "Hybrid (Accra, Ghana)",
    "is_verification_sample": true
  }'::jsonb
)
ON CONFLICT (certificate_code) DO UPDATE SET
  event_id = EXCLUDED.event_id,
  program_id = EXCLUDED.program_id,
  template_id = EXCLUDED.template_id,
  recipient_name = EXCLUDED.recipient_name,
  organization = EXCLUDED.organization,
  program_title = EXCLUDED.program_title,
  completion_date = EXCLUDED.completion_date,
  status = EXCLUDED.status,
  rendered_metadata = EXCLUDED.rendered_metadata;

INSERT INTO public.contacts (
  full_name,
  email,
  phone,
  organization,
  job_title,
  source,
  tags,
  events_attended_count,
  email_opt_in,
  sms_opt_in,
  last_engaged_at
)
VALUES
  (
    'TSL Advisory Desk (Seed Record)',
    'info@tslsustainability.com',
    '+233535065476',
    'TSL Sustainability',
    'Advisory & General Enquiries',
    'manual_import',
    ARRAY['seed_record', 'internal', 'advisory'],
    2,
    true,
    true,
    now()
  ),
  (
    'Ms. Abiba Nibalanaa Umar (Seed Record)',
    'u.abiba@tslsustainability.com',
    '+233535065476',
    'TSL Sustainability Academy',
    'Executive Assistant & Workshop Nominations',
    'manual_import',
    ARRAY['seed_record', 'internal', 'tsl_academy', 'ifrs_s1_s2'],
    2,
    true,
    true,
    now()
  ),
  (
    'Sample Corporate ESG Delegate (Seed Record)',
    'sample-delegate@tslsustainability.com',
    '+233555551917',
    'Sample Ghanaian Financial Institution',
    'Head of Sustainability Reporting',
    'academy_inquiry',
    ARRAY['seed_record', 'spie_2027', 'ifrs_s1_s2', 'banking'],
    1,
    true,
    true,
    now()
  )
ON CONFLICT (email) DO NOTHING;
