-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 014: Full 24-Page Official Company Profile Alignment
--   1. Add tertiary_phone, ghana_post_gps (with strict CHECK format guard),
--      and contact_display_config jsonb to public.site_settings
--   2. Align public.site_settings contact details, address, tagline & notice
--   3. Align cms_sections (about/team strictly to 8 official profile members,
--      new about/founder_message, enriched about/mission_approach,
--      about/overview, home/hero, 5-pillar home/partner_reasons,
--      new home/impact_platforms, contact/office_and_verticals)
--   4. Rename legacy MESTI -> MEST across cms_sections, events & news_articles;
--      update events.contact_phones & notification_templates to official lines
--   5. Upsert 4 new & enrich 4 existing public.services (all 9 SEO slugs kept)
--   6. Upsert 3 new public.academy_programs (TSL-ENV-205, TSL-HSE-206, TSL-ENR-207)
--   7. Upsert all 21 official Partners & Clients (p.21) + Summit Partners &
--      Sponsors (p.18) into public.partners_sponsors, preserving any uploaded
--      logo_url and setting verified SectorFusion Enterprise WebP logo
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: Safe to re-run without duplicates or clobbering staff uploads.
-- ============================================================================

-- ============================================================================
-- 1. SITE SETTINGS SCHEMA EXTENSIONS (3rd Phone, GhanaPostGPS & Display Flags)
-- ============================================================================

ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS tertiary_phone text,
  ADD COLUMN IF NOT EXISTS ghana_post_gps text,
  ADD COLUMN IF NOT EXISTS contact_display_config jsonb NOT NULL DEFAULT '{"show_email":true,"show_support_phone":true,"show_secondary_phone":true,"show_tertiary_phone":true,"show_address":true,"show_ghana_post_gps":false}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'site_settings'
      AND c.conname = 'site_settings_ghana_post_gps_format_check'
  ) THEN
    ALTER TABLE public.site_settings
      ADD CONSTRAINT site_settings_ghana_post_gps_format_check
      CHECK (
        ghana_post_gps IS NULL
        OR ghana_post_gps = ''
        OR ghana_post_gps ~ '^[A-Z]{2}-[0-9]{3,4}-[0-9]{4}$'
      );
  END IF;
END $$;

-- ============================================================================
-- 2. ALIGN SITE SETTINGS SINGLETON (Official 3 Phones, Address & Tagline)
-- ============================================================================

UPDATE public.site_settings
SET
  address = 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana',
  support_phone = '+233 244 641 447',
  secondary_phone = '+233 (0) 302 720 629',
  tertiary_phone = '+233 (0) 53 506 5476',
  primary_email = 'info@tslsustainability.com',
  tagline = 'Tomorrow''s Prosperity, Today''s Responsibility',
  ghana_post_gps = COALESCE(NULLIF(btrim(ghana_post_gps), ''), NULL),
  contact_display_config = COALESCE(
    contact_display_config,
    '{"show_email":true,"show_support_phone":true,"show_secondary_phone":true,"show_tertiary_phone":true,"show_address":true,"show_ghana_post_gps":false}'::jsonb
  ),
  maintenance_message = 'TSL Sustainability is completing scheduled systems maintenance. For urgent workshop or advisory enquiries, email info@tslsustainability.com or call +233 244 641 447, +233 (0) 302 720 629, or +233 (0) 53 506 5476.'
WHERE singleton_key = 'default';

-- ============================================================================
-- 3. CMS SECTIONS — STRICTLY 8 OFFICIAL TEAM MEMBERS & OFFICIAL NARRATIVES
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
  -- 3a. Official 8-Member Leadership & Specialist Team (Profile p.10–11)
  (
    'about',
    'team',
    'Meet Our Team',
    'Our multidisciplinary leadership and ESG specialist team uniting global sustainability standards with deep indigenous African expertise.',
    'Our People',
    'TSL Sustainability''s leadership and technical specialists bring together executive governance, financial stewardship, regulatory compliance, operational execution, and deep ESG advisory capability from our headquarters in Accra, Ghana.',
    'Work With Us — View Open Roles',
    '/careers',
    NULL,
    NULL,
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp',
    'Dr. Ing. Shelter Lotsu, Founder and CEO of TSL Sustainability Ltd.',
    '[
      {
        "name": "Dr. Ing. Shelter Lotsu",
        "role": "Founder & CEO, TSL Sustainability Ltd.",
        "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp",
        "bio": "Founder and Chief Executive Officer of TSL Sustainability Ltd. Leads the firm''s pan-African ESG consulting practice, corporate capacity building through TSL Academy, and strategic partnerships blending global sustainability standards with indigenous insights."
      },
      {
        "name": "Mr. Henry Lotsu",
        "role": "Chief Financial Officer",
        "photo_url": null,
        "bio": "Leads financial stewardship, treasury governance, commercial controls, and institutional financial planning across TSL Sustainability''s advisory mandates, executive training programmes, and strategic partnerships."
      },
      {
        "name": "Mr. Dyson Jumpah",
        "role": "Chief Compliance Officer",
        "photo_url": null,
        "bio": "Oversees regulatory compliance, governance integrity frameworks, ethical standards, and institutional risk alignment across TSL Sustainability''s operations and client engagements."
      },
      {
        "name": "Dr. Alemu H. Girmisso",
        "role": "(Fractional) Chief Operating Officer",
        "photo_url": null,
        "bio": "Guides operational strategy, delivery governance, and cross-functional execution across TSL Sustainability''s consulting mandates, learning platforms, and pan-African sustainability initiatives."
      },
      {
        "name": "Mr. Paul K. Ocran",
        "role": "ESG Specialist",
        "photo_url": null,
        "bio": "Advises corporate and institutional clients on ESG strategy design, sustainability reporting diagnostics, environmental and social performance assessments, and stakeholder alignment."
      },
      {
        "name": "Mr. Emmanuel Zinsu",
        "role": "ESG & Sustainability Expert",
        "photo_url": null,
        "bio": "Provides specialist ESG and sustainability advisory across corporate climate disclosure readiness, environmental management, and sustainable business transformation engagements."
      },
      {
        "name": "Angel Mgawe",
        "role": "ESG & Sustainability Expert",
        "photo_url": null,
        "bio": "Delivers technical ESG and sustainability guidance supporting organizations in embedding environmental, social, and governance discipline into corporate strategy, reporting, and operations."
      },
      {
        "name": "Ms. Abiba Umar",
        "role": "Executive Assistant",
        "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/abiba.webp",
        "email": "u.abiba@tslsustainability.com",
        "bio": "Coordinates executive office operations, advisory correspondence, TSL Academy workshop nominations, and stakeholder scheduling from TSL Sustainability''s Accra office."
      }
    ]'::jsonb,
    20,
    true
  ),

  -- 3b. Official Founder's Message (Profile p.6–7 — NEW published section)
  (
    'about',
    'founder_message',
    'Founder''s Message',
    'Dr. Ing. Shelter Lotsu — Founder & CEO, TSL Sustainability Ltd.',
    'From the Founder & CEO',
    E'At TSL Sustainability, we believe that enduring prosperity is built on the choices institutions make today. Across Africa, businesses, financial institutions, and public agencies are navigating a decisive shift—where environmental stewardship, social responsibility, and transparent governance are no longer peripheral commitments, but essential foundations of resilience, competitiveness, and long-term capital access.\n\nWe established TSL Sustainability to equip organizations across Africa to meet this moment with clarity and rigour. By blending internationally recognized sustainability frameworks—including IFRS S1 & S2, GRI Standards, TCFD, SASB, EU Taxonomy, and the UN Sustainable Development Goals—with deep indigenous insight into African operational realities, we help leadership teams translate global standards into practical, measurable action.\n\nWe go beyond conventional consultancy. Through TSL Academy, our executive learning platforms, flagship convenings, and climate action and impact financing initiatives, we embed sustainability at every level—recognizing it as a catalyst for economic growth, talent development, and meaningful social impact. Together with our partners and clients, we are building resilient, ethical organizations that create lasting value for society, the environment, and the economy.\n\nDr. Ing. Shelter Lotsu\nFounder & CEO, TSL Sustainability Ltd.',
    'Explore Our Advisory Services',
    '/services',
    'Contact Our Office',
    '/contact',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp',
    'Dr. Ing. Shelter Lotsu, Founder and CEO of TSL Sustainability Ltd.',
    '[
      {
        "label": "Author",
        "value": "Dr. Ing. Shelter Lotsu"
      },
      {
        "label": "Position",
        "value": "Founder & CEO, TSL Sustainability Ltd."
      },
      {
        "label": "Our Motto",
        "value": "We embed sustainability at every level, recognizing it as a lever for economic growth, talent development, and meaningful social impact."
      }
    ]'::jsonb,
    12,
    true
  ),

  -- 3c. Official Guiding Principles: Vision, Mission, Who We Are, What We Do, Our Approach & 4 Commitment Pillars (Profile p.12–13)
  (
    'about',
    'mission_approach',
    'Vision, Mission & Guiding Principles',
    'To be Africa''s most trusted and innovative ESG consulting firm, driving sustainable business transformation, fostering transparency, and advancing a resilient and equitable future.',
    'Guiding Principles',
    'To empower organizations to integrate Environmental, Social, Governance (ESG) principles into their strategy and operations, fostering transparency, resilience, and sustainable growth that align with global standards while advancing Africa''s development aspirations.',
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '[
      {
        "category": "vision",
        "title": "Our Vision",
        "description": "To be Africa''s most trusted and innovative ESG consulting firm, driving sustainable business transformation, fostering transparency, and advancing a resilient and equitable future."
      },
      {
        "category": "mission",
        "title": "Our Mission",
        "description": "To empower organizations to integrate Environmental, Social, Governance (ESG) principles into their strategy and operations, fostering transparency, resilience, and sustainable growth that align with global standards while advancing Africa''s development aspirations."
      },
      {
        "category": "who_we_are",
        "title": "Who We Are",
        "description": "A Ghana-based ESG and sustainability advisory firm working with corporations, governments, and financial institutions across Africa on IFRS S1 & S2, GRI Standards, EU Taxonomy, and the UN Sustainable Development Goals (SDGs)."
      },
      {
        "category": "what_we_do",
        "title": "What We Do",
        "description": "We deliver ESG strategy design, sustainability reporting, green finance readiness, stakeholder engagement, capacity building, data-driven assessments, executive training, and impact measurement."
      },
      {
        "category": "approach",
        "title": "Our Approach",
        "description": "We treat sustainability as a strategic advantage embedded in business DNA—bridging global standards with local African realities to deliver enduring value for people, planet, and prosperity."
      },
      {
        "category": "commitment",
        "title": "Institutional Capacity for ESG Integration",
        "description": "Building institutional capacity for ESG integration across boards, executive management, finance, risk, and operational teams."
      },
      {
        "category": "commitment",
        "title": "Transparency & Accountability Through Reporting",
        "description": "Promoting transparency and accountability through credible sustainability reporting aligned with IFRS S1 & S2, GRI, TCFD, SASB, and ISSA 5000."
      },
      {
        "category": "commitment",
        "title": "Access to Sustainable & Climate Finance",
        "description": "Supporting organizations and project sponsors in accessing sustainable finance, green credit facilities, and climate impact financing."
      },
      {
        "category": "commitment",
        "title": "Alignment with National & Global Sustainability Goals",
        "description": "Empowering leadership to align corporate actions and investment decisions with national development priorities and global sustainability goals."
      }
    ]'::jsonb,
    15,
    true
  ),

  -- 3d. Official Company Overview (Profile p.8–9 + 3 Official Phones & Address)
  (
    'about',
    'overview',
    'About TSL Sustainability',
    'A distinguished indigenous ESG consulting and executive training firm advancing sustainable transformation across Ghana and Africa.',
    'Company Overview',
    'TSL Sustainability Ltd is a distinguished indigenous ESG consulting and training firm headquartered in Accra, Ghana, serving corporations, financial institutions, and public agencies across Africa under our guiding promise: "Tomorrow''s Prosperity, Today''s Responsibility." We go beyond consultancy—we create comprehensive learning platforms through TSL Academy (an ISSB Training Partner), lead impactful sustainability and climate action projects, and forge strategic partnerships that embed sustainability at every level as a lever for economic growth, talent development, and meaningful social impact.',
    'Explore Our Services',
    '/services',
    'Contact Our Office',
    '/contact',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/group.webp',
    'TSL Sustainability delegates and leadership group photograph in Accra',
    '[
      {"label": "Headquarters", "value": "House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana"},
      {"label": "Academy Accreditation", "value": "ISSB Training Partner (TSL Academy)"},
      {"label": "Core Frameworks", "value": "IFRS S1 & S2, GRI Standards, SASB, TCFD, EU Taxonomy, UN SDGs & ISSA 5000"},
      {"label": "Contact Desk", "value": "info@tslsustainability.com | +233 244 641 447 | +233 (0) 302 720 629 | +233 (0) 53 506 5476"}
    ]'::jsonb,
    10,
    true
  ),

  -- 3e. Home Hero — Retaining ISSB Training Partner / ICAG Alignment + Official Welcome Message (p.3)
  (
    'home',
    'hero',
    'Tomorrow''s Prosperity, Today''s Responsibility',
    'At TSL Sustainability, we understand the complex challenges businesses face in embedding sustainability into their core operations. That is why we go beyond consultancy—we create innovative learning platforms, lead impactful projects, and forge partnerships that accelerate meaningful change.',
    'TSL Sustainability & TSL Academy — ISSB Training Partner',
    'Headquartered in Accra, Ghana and serving organizations across Africa, we pair ISSB Training Partner executive education with board-level ESG advisory, IFRS S1 & S2 disclosure readiness ahead of Ghana''s ICAG adoption timeline, Scope 1 & 2 GHG accounting, and ISSA 5000 limited assurance preparation.',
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

  -- 3f. Official 5 "Why Choose TSL Sustainability" Pillars (Profile p.22)
  (
    'home',
    'partner_reasons',
    'Why Choose TSL Sustainability',
    'Five institutional strengths uniting global sustainability frameworks with deep indigenous African expertise.',
    'Why Choose Us',
    'We embed sustainability at every level, recognizing it as a lever for economic growth, talent development, and meaningful social impact—combining ISSB Training Partner rigour with practical implementation across African markets.',
    'Meet Our Leadership Team',
    '/about',
    'Request a Consultation',
    '/contact',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/academy/training-1.webp',
    'TSL Sustainability facilitators engaging corporate executives during a workshop session',
    '[
      {
        "title": "Expertise",
        "description": "Multidisciplinary ESG specialists, ISSB Training Partner faculty, and technical advisors grounded in IFRS S1 & S2, GRI Standards, TCFD, SASB, EU Taxonomy, and ISSA 5000 assurance readiness."
      },
      {
        "title": "Tailored Solutions",
        "description": "Practical, sector-specific advisory and bespoke in-house capacity building shaped around each institution''s governance maturity, industry exposure, and regulatory timetable."
      },
      {
        "title": "Proven Results",
        "description": "Demonstrated delivery across major Ghanaian and African enterprises, financial institutions, utilities, regulators, and continental convenings including the Africa Global ESG & Sustainability Reporting Summit."
      },
      {
        "title": "Local Insight, Global Standards",
        "description": "Indigenous African market understanding bridged directly to global frameworks and Ghana''s ICAG phased 2027/2028 mandatory IFRS S1 & S2 adoption roadmap."
      },
      {
        "title": "Commitment to Impact",
        "description": "Dedicated to lasting institutional transformation—strengthening transparency, unlocking sustainable and climate finance, and creating long-term value for people, planet, and prosperity."
      }
    ]'::jsonb,
    30,
    true
  ),

  -- 3g. Official 3 Impact Platforms (Profile p.18–19 — NEW published section)
  (
    'home',
    'impact_platforms',
    'Our Impact Platforms',
    'Going beyond consultancy to convene continental leadership, deliver thematic learning clinics, and mobilize climate action and impact financing.',
    'Beyond Consultancy',
    'TSL Sustainability accelerates institutional change across Africa through three interconnected impact platforms bridging policy dialogue, practical workforce training, and bankable climate finance execution.',
    'Explore Summits & Events',
    '/events',
    'Climate Action & Impact Financing',
    '/services/climate-action-projects-impact-financing',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/panel.webp',
    'Leaders and delegates at a TSL Sustainability continental ESG convening in Accra',
    '[
      {
        "title": "ESG Summits, Conferences & Roundtables",
        "subtitle": "Flagship Continental Convenings",
        "description": "High-level platforms uniting ministries, regulators, boards, investors, and global sustainability leaders—including the Africa Global ESG & Sustainability Reporting Summit and Africa Climate Forum 2026.",
        "highlights": [
          "Africa Global ESG & Sustainability Reporting Summit",
          "Africa Climate Forum 2026 — Mobilising Public-Private Action Towards Climate",
          "Executive ESG & Sustainability Roundtable Breakfast Series"
        ],
        "cta_label": "Explore Summits & Events",
        "url": "/events"
      },
      {
        "title": "Webinars & Thematic Workshops",
        "subtitle": "TSL Academy Practical Learning Tracks",
        "description": "Targeted executive workshops, masterclasses, and live virtual webinars equipping organizations to operationalize sustainability standards and capital-market readiness.",
        "highlights": [
          "Climate finance",
          "Sustainable procurement",
          "Green innovation",
          "Corporate transparency"
        ],
        "cta_label": "Explore TSL Academy",
        "url": "/academy"
      },
      {
        "title": "Climate Action Projects & Impact Financing",
        "subtitle": "Mobilizing Bankable Climate Solutions",
        "description": "Structuring and preparing climate-resilient programmes that connect African utilities, agribusinesses, infrastructure sponsors, and communities with climate and blended impact capital.",
        "highlights": [
          "Climate Action Fund Initiatives",
          "Project Preparation & Impact Financing",
          "Sustainable Infrastructure & Energy Projects",
          "Community Resilience & Adaptation Programs"
        ],
        "cta_label": "Explore Climate & Impact Advisory",
        "url": "/services/climate-action-projects-impact-financing"
      }
    ]'::jsonb,
    45,
    true
  ),

  -- 3h. Contact Office & Verticals (3 Official Phones, Standardized Address & New Sector Verticals)
  (
    'contact',
    'office_and_verticals',
    'Engage TSL Sustainability & TSL Academy',
    'Speak with our Accra advisory and training coordination desk for ESG proposals, corporate cohort nominations, or event sponsorship.',
    'Contact & Request for Proposal',
    'Whether your institution is preparing for Ghana''s 1 January 2027 mandatory IFRS S1 and S2 reporting milestone, seeking a Scope 1 and 2 GHG baseline, advancing Electricity & Power or Agriculture sector sustainability, or nominating a corporate team for TSL Academy, our desk responds promptly.',
    'Submit an Inquiry Below',
    '#inquiry-form',
    'Browse Upcoming Workshops',
    '/events',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/gallery/v6.webp',
    'Executives networking and exchanging insights at a TSL Sustainability event in Accra',
    '[
      {"label": "Office Address", "value": "House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana"},
      {"label": "General & Advisory Desk", "value": "info@tslsustainability.com"},
      {"label": "Executive Assistant & Nominations", "value": "Ms. Abiba Umar — u.abiba@tslsustainability.com"},
      {"label": "Telephone", "value": "+233 244 641 447 | +233 (0) 302 720 629 | +233 (0) 53 506 5476"},
      {"label": "Industry Verticals Served", "value": "Electricity & Power, Agriculture & Agribusiness, Banking & Financial Services, Extractive (Mining / Oil & Gas), Manufacturing, Construction & Infrastructure, Energy, Waste & Circular Economy, Insurance, Retail & Apparel, Medical & Healthcare, Food Service, Travel & Tourism, Communications"}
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

-- Standardize Teshie Nungua Estates spelling in remaining CMS sections
UPDATE public.cms_sections
SET
  subtitle = REPLACE(subtitle, 'Teshie-Nungua Estates', 'Teshie Nungua Estates'),
  body = REPLACE(body, 'Teshie-Nungua Estates', 'Teshie Nungua Estates'),
  items = REPLACE(items::text, 'Teshie-Nungua Estates', 'Teshie Nungua Estates')::jsonb
WHERE COALESCE(subtitle, '') LIKE '%Teshie-Nungua Estates%'
   OR COALESCE(body, '') LIKE '%Teshie-Nungua Estates%'
   OR items::text LIKE '%Teshie-Nungua Estates%';

-- ============================================================================
-- 4. RENAME LEGACY MESTI -> MEST & ALIGN EVENT PHONES / NOTIFICATION TEMPLATES
-- ============================================================================

-- 4a. Rename MESTI -> MEST in cms_sections
UPDATE public.cms_sections
SET
  title = REPLACE(REPLACE(title, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST'),
  subtitle = REPLACE(REPLACE(subtitle, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST'),
  body = REPLACE(REPLACE(body, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST'),
  items = REPLACE(REPLACE(items::text, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST')::jsonb
WHERE COALESCE(title, '') LIKE '%MESTI%'
   OR COALESCE(subtitle, '') LIKE '%MESTI%'
   OR COALESCE(body, '') LIKE '%MESTI%'
   OR items::text LIKE '%MESTI%';

-- 4b. Rename MESTI -> MEST in events
UPDATE public.events
SET
  summary = REPLACE(REPLACE(summary, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST'),
  description = REPLACE(REPLACE(description, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST'),
  partner_logos = REPLACE(REPLACE(partner_logos::text, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST')::jsonb
WHERE COALESCE(summary, '') LIKE '%MESTI%'
   OR COALESCE(description, '') LIKE '%MESTI%'
   OR partner_logos::text LIKE '%MESTI%';

-- 4c. Rename MESTI -> MEST in news_articles
UPDATE public.news_articles
SET
  excerpt = REPLACE(REPLACE(excerpt, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST'),
  body = REPLACE(REPLACE(body, 'Ministry of Environment, Science, Technology and Innovation (MESTI)', 'Ministry of Environment, Science & Technology (MEST)'), 'MESTI', 'MEST')
WHERE COALESCE(excerpt, '') LIKE '%MESTI%'
   OR COALESCE(body, '') LIKE '%MESTI%';

-- 4d. Update events.contact_phones to the 3 official Company Profile lines
UPDATE public.events
SET contact_phones = '["+233 244 641 447", "+233 (0) 302 720 629", "+233 (0) 53 506 5476"]'::jsonb
WHERE contact_phones IS NULL
   OR contact_phones::text LIKE '%555 551 917%'
   OR contact_phones::text LIKE '%535 065 476%';

-- 4e. Update notification_templates with official address & 3 phone numbers
UPDATE public.notification_templates
SET
  body_html = REPLACE(
    REPLACE(
      REPLACE(body_html, 'HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana', 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana'),
      '+233 (0) 535 065 476',
      '+233 244 641 447 | +233 (0) 302 720 629 | +233 (0) 53 506 5476'
    ),
    '+233 (0) 555 551 917',
    '+233 (0) 302 720 629'
  ),
  body_text = REPLACE(
    REPLACE(
      REPLACE(body_text, 'HSE No.2 Sunflower Lane, Lily Street, Teshie-Nungua Estates, Accra, Ghana', 'House No. 2, Sunflower Lane, Lily Street, Teshie Nungua Estates, Accra, Ghana'),
      '+233 (0) 535 065 476',
      '+233 244 641 447 | +233 (0) 302 720 629 | +233 (0) 53 506 5476'
    ),
    '+233 (0) 555 551 917',
    '+233 (0) 302 720 629'
  )
WHERE COALESCE(body_html, '') LIKE '%535 065 476%'
   OR COALESCE(body_html, '') LIKE '%555 551 917%'
   OR COALESCE(body_html, '') LIKE '%HSE No.2%'
   OR body_text LIKE '%535 065 476%'
   OR body_text LIKE '%555 551 917%'
   OR body_text LIKE '%HSE No.2%';

-- ============================================================================
-- 5. SERVICES — ADD 4 NEW PRACTICES & ENRICH 4 EXISTING (ALL 9 SLUGS KEPT)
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
  -- 5a. ENRICHED existing service 1: esg-strategy-crafting
  (
    'esg-strategy-crafting',
    'ESG Strategy & Advisory',
    'ESG Advisory',
    'Tailored corporate ESG strategies, risk and opportunity assessments, and IFRS Sustainability Reporting gap assessments aligned with IFRS S1 & S2, GRI, SASB, and TCFD.',
    'TSL Sustainability works with boards of directors and executive committees to design enterprise ESG strategies aligned with corporate vision, operational realities in Ghana and Africa, and global investor expectations. Our advisory covers GRI, SASB, TCFD, and IFRS S1 & S2 alignment, sustainability risk and opportunity assessments, structured gap analysis and action planning, and IFRS Sustainability Reporting Gap Assessment and implementation support.',
    '[
      "Baseline ESG maturity diagnostic, risk & opportunity assessment, and peer benchmarking",
      "IFRS Sustainability Reporting Gap Assessment & phased implementation action plan",
      "Board-approved ESG policy architecture aligned to IFRS S1 & S2, GRI, SASB, TCFD, EU Taxonomy, and UN SDGs",
      "Multi-year strategic roadmap integrating sustainability risks into enterprise risk management (ERM) and executive KPIs"
    ]'::jsonb,
    'Boards of Directors, CEOs, Chief Strategy Officers, Chief Risk Officers',
    'IFRS S1 & S2 / GRI / SASB / TCFD / EU Taxonomy / UN SDGs',
    'Compass',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-1.webp',
    10,
    true,
    true
  ),

  -- 5b. ENRICHED existing service 2: esg-sustainability-reporting-ifrs-s1-s2
  (
    'esg-sustainability-reporting-ifrs-s1-s2',
    'ESG & Sustainability Reporting (IFRS S1 & S2, GRI, TCFD & SASB)',
    'Sustainability Reporting',
    'End-to-end data collection, validation, materiality assessments, and investor-grade sustainability disclosures aligned with IFRS S1 & S2, GRI, TCFD, and SASB.',
    'With mandatory IFRS S1 and S2 reporting taking effect in Ghana for Significant Public Interest Entities from 1 January 2027 and Other Mandatory Adopters from 1 January 2028, preparers require disciplined reporting systems. We guide finance and sustainability teams through ESG data collection, validation, and analysis, financial and double materiality assessments, sustainability report production aligned with IFRS S1 & S2, GRI, TCFD, and SASB, and stakeholder transparency.',
    '[
      "IFRS S1 & IFRS S2 readiness gap assessment mapped to Ghana ICAG adoption milestones",
      "ESG data collection, validation, analysis, and materiality assessment (financial and double materiality)",
      "Investor-grade sustainability and ESG report drafting aligned to IFRS S1 & S2, GRI Standards, TCFD, and SASB",
      "Reporting calendar, cross-functional disclosure controls, and stakeholder transparency readiness pack"
    ]'::jsonb,
    'CFOs, Financial Controllers, Listed Entities, Banks, Insurers, SPIEs and OMAs',
    'IFRS S1 & S2 (ISSB) / GRI / TCFD / SASB / ICAG Roadmap',
    'FileSpreadsheet',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-2.webp',
    20,
    true,
    true
  ),

  -- 5c. ENRICHED existing service 3: scope-1-2-ghg-accounting-transparency
  (
    'scope-1-2-ghg-accounting-transparency',
    'Climate Change, Environmental Management & Scope 1 & 2 GHG Accounting',
    'Climate & Carbon',
    'Scope 1 & 2 GHG inventories, carbon footprint & net-zero planning, Environmental & Social Impact Assessments (ESIA), sustainable waste management, and climate adaptation.',
    'TSL Sustainability helps organizations manage climate transition and physical environmental risks with technical precision. Combining GHG Protocol Scope 1 and Scope 2 emissions accounting under IFRS S2 with comprehensive environmental management, we deliver carbon footprinting and net-zero transition planning, Environmental and Social Impact Assessments (ESIA), sustainable resource and waste reduction programmes, and climate adaptation and resilience strategies.',
    '[
      "Scope 1 & Scope 2 GHG inventory workbook, emission factor register, and IFRS S2 climate metrics",
      "Corporate carbon footprint baseline and science-aligned net-zero transition planning",
      "Environmental and Social Impact Assessments (ESIA) and environmental management plans",
      "Sustainable resource stewardship, waste reduction systems, and climate adaptation & resilience planning"
    ]'::jsonb,
    'Operations Directors, Sustainability & HSE Leads, Manufacturing, Extractives, Energy & Banking Sectors',
    'GHG Protocol / IFRS S2 / ESIA / Net-Zero / Climate Adaptation',
    'CloudFog',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/scope-1-2-ghg-industrial.webp',
    30,
    true,
    true
  ),

  -- 5d. ENRICHED existing service 4: stakeholder-collaboration-governance
  (
    'stakeholder-collaboration-governance',
    'Social Impact, Community Engagement & Stakeholder Governance',
    'ESG Advisory',
    'Social Impact Assessments (SIA), community development and empowerment, Diversity, Equity & Inclusion (DEI) program design, and structured stakeholder governance.',
    'Credible sustainability performance relies on measurable social value and transparent engagement with employees, regulators, investors, and host communities. TSL Sustainability conducts Social Impact Assessments and ongoing impact monitoring, designs community development and empowerment initiatives, builds Diversity, Equity, and Inclusion (DEI) programmes, and establishes stakeholder dialogue and grievance protocols aligned with governance disclosures.',
    '[
      "Social Impact Assessments (SIA), social baseline studies, and impact monitoring frameworks",
      "Host-community development, empowerment, and social license to operate programmes",
      "Diversity, Equity, and Inclusion (DEI) policy and workplace programme design",
      "Stakeholder mapping, facilitated dialogue forums, grievance channels, and governance synthesis"
    ]'::jsonb,
    'Corporate Affairs Directors, HR & DEI Leads, Community Relations, Company Secretaries & Public Institutions',
    'AA1000SES / GRI Social / IFRS S1 Governance / DEI',
    'Users',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-9.webp',
    50,
    false,
    true
  ),

  -- 5e. NEW service 1: electricity-power-sector-esg
  (
    'electricity-power-sector-esg',
    'Electricity & Power Sector ESG Advisory',
    'Sector Verticals',
    'Specialized ESG maturity assessments, SDG 7 & SDG 13 sustainability strategies, green finance readiness, and GRI/SASB/TCFD/IFRS reporting for utilities, IPPs, and regulators.',
    'Power utilities, independent power producers (IPPs), transmission operators, and energy regulators face heightened scrutiny across grid decarbonization, energy access, community resettlement, and climate finance covenants. TSL Sustainability provides dedicated Electricity & Power sector ESG advisory covering gap and maturity assessments, sustainability strategies aligned with SDG 7 and SDG 13, energy transition and climate resilience capacity building, community social license programmes, and investor-grade disclosures.',
    '[
      "Electricity & Power sector ESG Gap and Maturity Assessment for utilities, IPPs, and regulators",
      "Sector sustainability and energy transition strategy aligned to UN SDG 7 and SDG 13",
      "Customized technical training on energy transition, green finance, and climate resilience",
      "Host-community social license to operate and transparent stakeholder engagement protocols",
      "Investor-grade sustainability reporting aligned with GRI, SASB Electric Utilities, TCFD, and IFRS S1 & S2"
    ]'::jsonb,
    'Power Utilities, Independent Power Producers (IPPs), Grid Operators, Energy Regulators & Project Sponsors',
    'SDG 7 / SDG 13 / GRI / SASB / TCFD / IFRS S1 & S2',
    'Zap',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/energy1.webp',
    100,
    true,
    true
  ),

  -- 5f. NEW service 2: agriculture-sector-sustainability
  (
    'agriculture-sector-sustainability',
    'Agriculture Sector Sustainability & Certification Advisory',
    'Sector Verticals',
    'Farm-to-market sustainability diagnostics, responsible sourcing, human rights & fair labor audits, and Rainforest Alliance, Fairtrade, and GRI Agriculture certification support.',
    'Agribusinesses, agricultural cooperatives, processors, and policymakers operate at the intersection of climate resilience, rural livelihoods, deforestation-free supply chains, and international buyer requirements. TSL Sustainability delivers specialized Agriculture sector advisory spanning farm-to-market sustainability gap assessments, responsible sourcing and supply chain traceability, ESG and regenerative agriculture training, human rights and fair labor audits, and certification readiness.',
    '[
      "Farm-to-market Sustainability Gap & Maturity Assessment for agribusinesses, cooperatives, and policymakers",
      "Responsible sourcing policies and farm-to-export supply chain traceability architecture",
      "ESG, climate-smart, and regenerative agriculture capacity-building programmes",
      "Human Rights and Fair Labor Audits across estates, outgrower schemes, and processing facilities",
      "Certification preparation and reporting alignment for Rainforest Alliance, Fairtrade, and GRI Agriculture"
    ]'::jsonb,
    'Agribusinesses, Commodity Exporters, Cooperatives, Food Processors & Agricultural Policymakers',
    'Rainforest Alliance / Fairtrade / GRI Agriculture / Human Rights Due Diligence',
    'Sprout',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-10.webp',
    110,
    false,
    true
  ),

  -- 5g. NEW service 3: governance-ethics-compliance
  (
    'governance-ethics-compliance',
    'Governance, Ethics & Compliance Advisory',
    'Governance & Risk',
    'Corporate governance structure and policy development, ethical supply chain management, and anti-corruption, regulatory compliance, and institutional integrity frameworks.',
    'Strong governance and ethical integrity underpin every credible ESG programme and capital-market relationship. TSL Sustainability advises boards, compliance officers, and executive leadership on governance structure and board committee charter development, ethical supply chain management protocols, and comprehensive anti-corruption, whistleblowing, and regulatory compliance integrity frameworks.',
    '[
      "Board governance structure review, committee charters, and enterprise sustainability policy development",
      "Ethical supply chain management standards, vendor integrity screening, and procurement controls",
      "Anti-corruption, anti-bribery, whistleblowing, and institutional compliance integrity frameworks",
      "Governance control documentation aligned to IFRS S1 governance disclosures and statutory codes"
    ]'::jsonb,
    'Boards of Directors, Chief Compliance Officers, Company Secretaries, Internal Audit & Legal Counsel',
    'Corporate Governance / Anti-Corruption / Ethical Supply Chain / IFRS S1',
    'Scale',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-14.webp',
    120,
    false,
    true
  ),

  -- 5h. NEW service 4: climate-action-projects-impact-financing
  (
    'climate-action-projects-impact-financing',
    'Climate Action Projects & Impact Financing',
    'Climate & Impact Finance',
    'Structuring Climate Action Fund initiatives, project preparation and impact financing, sustainable infrastructure & energy projects, and community resilience programmes.',
    'Bridging Africa''s climate finance gap requires bankable projects backed by rigorous ESG due diligence and measurable impact metrics. Through our Climate Action Projects & Impact Financing practice, TSL Sustainability partners with public agencies, DFIs, financial institutions, and corporate sponsors across four dedicated pillars: Climate Action Fund initiatives, project preparation and impact financing, sustainable infrastructure and energy projects, and community resilience and adaptation programmes.',
    '[
      "Climate Action Fund Initiatives — institutional fund readiness, governance, and eligibility structuring",
      "Project Preparation & Impact Financing — feasibility support, ESG due diligence, and blended-finance packaging",
      "Sustainable Infrastructure & Energy Projects — low-carbon infrastructure and clean energy transition advisory",
      "Community Resilience & Adaptation Programs — vulnerability diagnostics, adaptation design, and impact monitoring"
    ]'::jsonb,
    'Development Finance Institutions, Project Sponsors, Ministries, Utilities, Commercial Banks & Impact Investors',
    'Climate Finance / Blended Finance / SDG 13 / IFRS S2 / EU Taxonomy',
    'Landmark',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/green-finance-accra.webp',
    130,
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
-- 6. TSL ACADEMY — ADD 3 NEW OFFICIAL TRAINING FOCUS AREA PROGRAMMES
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
    'water-waste-biodiversity-management',
    'TSL-ENV-205',
    'Water, Waste & Biodiversity Management',
    'Resource Stewardship, Circular Waste Controls & Nature-Related Reporting Readiness',
    'Environmental Management',
    'hybrid',
    '2 Days (14 Hours)',
    'Environmental Managers, Operations & Plant Directors, ESG Leads, Extractives, Agribusiness & Manufacturing Teams',
    'Practical training on corporate water stewardship, circular waste reduction systems, biodiversity risk assessment, and measurable environmental disclosures.',
    'Aligned with TSL Sustainability''s official Environmental Management training track, this hybrid programme equips operational and sustainability teams to measure water withdrawal and effluent risks, design zero-waste and circular resource initiatives, assess land-use and biodiversity dependencies, and document auditable metrics for GRI and IFRS S1 reporting.',
    '[
      {"module": "Module 1", "title": "Corporate Water Stewardship & Resource Efficiency", "topics": ["Mapping site-level water withdrawal, consumption, and water-stress exposure", "Wastewater quality controls and regulatory compliance in Ghana and West Africa", "Setting credible water intensity KPIs and disclosure tables"]},
      {"module": "Module 2", "title": "Waste Management & Circular Economy Implementation", "topics": ["Hazardous and non-hazardous waste classification and tracking registers", "Waste hierarchy, industrial symbiosis, and diversion-from-landfill targets", "Vendor disposal verification and chain-of-custody documentation"]},
      {"module": "Module 3", "title": "Biodiversity Risk, Land Use & Nature Disclosures", "topics": ["Identifying biodiversity-sensitive sites and ecosystem dependencies", "Mitigation hierarchy and rehabilitation planning", "Structuring environmental metrics for GRI and IFRS S1 disclosures"]}
    ]'::jsonb,
    '[
      "Establish auditable water consumption and waste diversion tracking registers",
      "Design practical circular resource efficiency and waste reduction action plans",
      "Evaluate operational biodiversity impacts using structured mitigation frameworks",
      "Prepare decision-useful environmental disclosures aligned with GRI and IFRS S1"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder & CEO, TSL Sustainability Ltd.", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    NULL,
    'GHS',
    '14 Executive Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-16.webp',
    false,
    true,
    70
  ),
  (
    'hse-management-sustainability',
    'TSL-HSE-206',
    'Health, Safety & Environmental (HSE) Management for Sustainability',
    'Occupational Safety Systems, Incident Governance & Social Pillar Reporting',
    'HSE & Social Governance',
    'hybrid',
    '2 Days (14 Hours)',
    'HSE Managers, Site Supervisors, HR & Operations Directors, Risk & Compliance Leads, Construction, Mining & Industrial Teams',
    'Comprehensive executive and operational training linking workplace health, safety, and environmental management systems directly to ESG governance and sustainability reporting.',
    'Effective Health, Safety, and Environmental (HSE) management is central to both operational continuity and the Social and Environmental pillars of ESG. This hybrid TSL Academy programme equips practitioners to build proactive hazard controls, contractor safety governance, incident root-cause reporting, and auditable occupational safety KPIs aligned with international ESG frameworks.',
    '[
      {"module": "Module 1", "title": "HSE Governance & Regulatory Compliance Architecture", "topics": ["Linking HSE management systems (ISO 45001 / ISO 14001 principles) to ESG strategy", "Leadership accountability, safety committees, and statutory reporting", "Contractor and value-chain HSE oversight requirements"]},
      {"module": "Module 2", "title": "Hazard Identification, Risk Controls & Incident Investigation", "topics": ["Operational risk assessments and hierarchy of safety controls", "Emergency preparedness, response drills, and corrective action closure", "Embedding a proactive safety and environmental protection culture"]},
      {"module": "Module 3", "title": "HSE Metrics, Audit Trails & ESG Disclosures", "topics": ["Standardizing TRIR, LTIFR, near-miss, and environmental incident indicators", "Evidence governance for external assurance and DFI reviews", "Reporting occupational health and safety performance under GRI and IFRS S1"]}
    ]'::jsonb,
    '[
      "Align institutional HSE management systems with corporate ESG and board governance",
      "Implement standardized hazard, near-miss, and contractor safety oversight controls",
      "Compile consistent, audit-ready occupational health and safety KPIs",
      "Integrate HSE performance transparently into corporate sustainability disclosures"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder & CEO, TSL Sustainability Ltd.", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    NULL,
    'GHS',
    '14 Executive Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/services/about-17.webp',
    false,
    true,
    80
  ),
  (
    'energy-efficiency-renewable-transitions',
    'TSL-ENR-207',
    'Energy Efficiency & Renewable Transitions',
    'Clean Power Strategy, Industrial Energy Audits & SDG 7 / IFRS S2 Decarbonization',
    'Energy & Climate Transition',
    'hybrid',
    '2 Days (14 Hours)',
    'Energy Managers, Facility & Operations Engineers, Utility Executives, CFOs, Sustainability & Project Finance Teams',
    'Practical programme on corporate energy audits, energy efficiency investments, solar and clean power integration, and credible transition planning under SDG 7 and IFRS S2.',
    'Designed for organizations navigating rising energy costs, grid reliability pressures, and climate disclosure expectations, this hybrid TSL Academy programme delivers practical methodologies for baseline energy auditing, commercial renewable transition planning, power purchase structuring, and quantifying emissions reductions under IFRS S2 and SDG 7.',
    '[
      {"module": "Module 1", "title": "Energy Baselines, Audits & Efficiency Opportunities", "topics": ["Conducting structured facility and fleet energy intensity assessments", "Prioritizing high-ROI energy efficiency retrofits and load management", "Connecting energy efficiency savings directly to Scope 1 & Scope 2 GHG reductions"]},
      {"module": "Module 2", "title": "Renewable Energy Integration & Transition Pathways", "topics": ["Evaluating commercial solar PV, battery storage, and clean power procurement", "Navigating Electricity & Power sector transition policies and SDG 7 / SDG 13 alignment", "Assessing technical, financial, and operational risks of energy transition projects"]},
      {"module": "Module 3", "title": "Financing Clean Transitions & IFRS S2 Transition Disclosures", "topics": ["Structuring bankable green finance and impact financing cases for energy upgrades", "Documenting renewable energy certificates, PPA evidence, and emissions factors", "Communicating credible climate transition plans under IFRS S2 and TCFD"]}
    ]'::jsonb,
    '[
      "Baseline organizational energy consumption and identify prioritized efficiency levers",
      "Evaluate renewable energy and hybrid clean power options for African operations",
      "Build financial and ESG business cases for energy transition and green financing",
      "Translate energy efficiency and renewable gains into auditable IFRS S2 disclosures"
    ]'::jsonb,
    '[
      {"name": "Dr. Ing. Shelter Lotsu", "role": "Founder & CEO, TSL Sustainability Ltd.", "photo_url": "https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/team/dr-lotsu.webp"}
    ]'::jsonb,
    NULL,
    'GHS',
    '14 Executive Hours (Verifiable Certificate)',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/events/energy2.webp',
    false,
    true,
    90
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
-- 7. PARTNERS, CLIENTS & SPONSORS (All 21 Profile p.21 + Summit p.18 Partners)
--    Preserves existing 5 valid slugs & NEVER overwrites uploaded logo_url!
-- ============================================================================

INSERT INTO public.partners_sponsors (
  name,
  slug,
  category,
  logo_url,
  website_url,
  description,
  event_id,
  featured_on_home,
  is_published,
  display_order
)
VALUES
  -- 7a. Regulatory Partners (4 from Profile p.21; ICAG already exists as institute-of-chartered-accountants-ghana-icag)
  (
    'Ministry of Energy and Green Transition (Republic of Ghana)',
    'ministry-of-energy-and-green-transition',
    'regulatory_partner',
    NULL,
    NULL,
    'Republic of Ghana ministry leading national energy transition, clean power policy, and sustainable energy sector alignment.',
    NULL,
    true,
    true,
    60
  ),
  (
    'Ministry of Environment, Science & Technology (MEST)',
    'ministry-of-environment-science-technology-mest',
    'regulatory_partner',
    NULL,
    NULL,
    'Republic of Ghana ministry overseeing environmental governance, climate policy, science, and sustainable technology.',
    NULL,
    true,
    true,
    70
  ),
  (
    'Securities and Exchange Commission (SEC Ghana)',
    'securities-and-exchange-commission-ghana',
    'regulatory_partner',
    NULL,
    NULL,
    'Ghana''s capital markets regulator advancing transparent sustainability and ESG reporting across listed issuers and market operators.',
    NULL,
    true,
    true,
    80
  ),
  (
    'Ghana Standards Authority (GSA)',
    'ghana-standards-authority-gsa',
    'regulatory_partner',
    NULL,
    NULL,
    'National standards body supporting quality assurance, environmental compliance, and institutional standards across Ghanaian industry.',
    NULL,
    true,
    true,
    90
  ),

  -- 7b. Strategic Partners (4 from Profile p.21 + 4 Summit Strategic Partners from p.18)
  (
    'PwC',
    'pwc-ghana',
    'strategic_partner',
    NULL,
    NULL,
    'Global assurance, advisory, and ESG strategic partner collaborating on sustainability reporting and continental summit convenings.',
    NULL,
    true,
    true,
    100
  ),
  (
    'Inogen Alliance',
    'inogen-alliance',
    'strategic_partner',
    NULL,
    NULL,
    'Global network of environmental, health, safety, and sustainability consultancies partnering with TSL Sustainability across Africa.',
    NULL,
    true,
    true,
    110
  ),
  (
    'SectorFusion Enterprise',
    'sector-fusion-enterprise',
    'strategic_partner',
    'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/sectorfusion-enterprise.webp',
    'https://www.sectorfusionenterprise.com',
    'Digital engineering and technology partner powering TSL Sustainability''s enterprise web platform, TSL Academy portals, and digital transformation initiatives.',
    NULL,
    true,
    true,
    120
  ),
  (
    'Centre for Law-Business-Economy',
    'centre-for-law-business-economy',
    'strategic_partner',
    NULL,
    NULL,
    'Research and policy partner collaborating on legal, regulatory, governance, and sustainable economic development frameworks.',
    NULL,
    true,
    true,
    130
  ),
  (
    'Association of Ghana Industries (AGI)',
    'association-of-ghana-industries-agi',
    'strategic_partner',
    NULL,
    NULL,
    'Leading Ghanaian industry association partnering on private-sector ESG readiness and the Africa Global ESG & Sustainability Reporting Summit.',
    NULL,
    true,
    true,
    140
  ),
  (
    'UN Global Compact Network Ghana',
    'un-global-compact-network-ghana',
    'strategic_partner',
    NULL,
    NULL,
    'Local network of the United Nations Global Compact partnering on corporate sustainability leadership, human rights, and ESG convenings.',
    NULL,
    true,
    true,
    150
  ),
  (
    'Mövenpick Ambassador Hotel Accra',
    'movenpick-ambassador-hotel-accra',
    'strategic_partner',
    NULL,
    NULL,
    'Strategic hospitality and venue partner for the flagship Africa Global ESG & Sustainability Reporting Summit in Accra.',
    NULL,
    false,
    true,
    160
  ),
  (
    'Perception Management International',
    'perception-management-international',
    'strategic_partner',
    NULL,
    NULL,
    'Strategic communications and convening partner supporting executive summit delivery and stakeholder outreach.',
    NULL,
    false,
    true,
    170
  ),

  -- 7c. Corporate & Institutional Clients (13 official Clients from Profile p.21)
  (
    'KPMG',
    'kpmg-ghana',
    'client',
    NULL,
    NULL,
    'Professional services and advisory institution engaged across TSL Sustainability''s corporate ESG and reporting ecosystem.',
    NULL,
    true,
    true,
    200
  ),
  (
    'EXIMBANK Ghana',
    'eximbank-ghana',
    'client',
    NULL,
    NULL,
    'Ghana Export-Import Bank supporting sustainable export finance, green industrial growth, and institutional ESG readiness.',
    NULL,
    true,
    true,
    210
  ),
  (
    'Imperial Homes',
    'imperial-homes',
    'client',
    NULL,
    NULL,
    'Real estate and residential development leader advancing sustainable building practices and ESG governance in Ghana.',
    NULL,
    true,
    true,
    220
  ),
  (
    'Cardinal Namdini (SD-GOLD)',
    'cardinal-namdini-sd-gold',
    'client',
    NULL,
    NULL,
    'Large-scale gold mining enterprise collaborating on responsible mining, environmental stewardship, and sustainability reporting.',
    NULL,
    true,
    true,
    230
  ),
  (
    'CBI Ghana Ltd',
    'cbi-ghana-ltd',
    'client',
    NULL,
    NULL,
    'Industrial building materials and cement producer advancing low-carbon manufacturing and ESG operational excellence in Ghana.',
    NULL,
    true,
    true,
    240
  ),
  (
    'Jospong Group of Companies (JGC)',
    'jospong-group-of-companies',
    'client',
    NULL,
    NULL,
    'Diversified Ghanaian conglomerate spanning waste management, circular economy, sanitation, and industrial sustainability.',
    NULL,
    true,
    true,
    250
  ),
  (
    'Societe Generale',
    'societe-generale-ghana',
    'client',
    NULL,
    NULL,
    'Leading commercial financial institution advancing sustainable banking principles, climate risk governance, and ESG disclosure readiness.',
    NULL,
    true,
    true,
    260
  ),
  (
    'Ghana Manganese Company Limited (GMC)',
    'ghana-manganese-company-gmc',
    'client',
    NULL,
    NULL,
    'Major Ghanaian extractive enterprise collaborating on environmental management, community impact, and responsible mining governance.',
    NULL,
    true,
    true,
    270
  ),
  (
    'Interplast',
    'interplast-ghana',
    'client',
    NULL,
    NULL,
    'West African piping and industrial manufacturing leader advancing resource efficiency, quality governance, and ESG reporting.',
    NULL,
    true,
    true,
    280
  ),
  (
    'Blue Skies',
    'blue-skies-ghana',
    'client',
    NULL,
    NULL,
    'Leading fresh-fruit agribusiness and exporter championing ethical sourcing, community empowerment, and agricultural sustainability.',
    NULL,
    true,
    true,
    290
  ),
  (
    'Ghana Rubber Products (GRP)',
    'ghana-rubber-products-grp',
    'client',
    NULL,
    NULL,
    'Industrial manufacturing client advancing responsible supply chain management, workplace safety, and sustainability performance.',
    NULL,
    true,
    true,
    300
  ),
  (
    'VALCO (Volta Aluminium Company Limited)',
    'valco-volta-aluminium-company',
    'client',
    NULL,
    NULL,
    'Flagship Ghanaian aluminium smelter advancing industrial decarbonization, energy transition alignment, and ESG governance.',
    NULL,
    true,
    true,
    310
  ),
  (
    'GRIDCo (Ghana Grid Company)',
    'gridco-ghana-grid-company',
    'client',
    NULL,
    NULL,
    'Ghana''s national electricity transmission utility collaborating on power-sector ESG governance, clean energy integration, and resilience.',
    NULL,
    true,
    true,
    320
  ),

  -- 7d. Institutional Summit Sponsors (2 from Profile p.18; TAHAT Global already exists as tahat-global-ltd)
  (
    'Rango',
    'rango-construction',
    'institutional_sponsor',
    NULL,
    NULL,
    'Infrastructure and construction partner sponsoring TSL Sustainability''s Africa Global ESG & Sustainability Reporting Summit.',
    NULL,
    false,
    true,
    400
  ),
  (
    'HPC AG',
    'hpc-ag',
    'institutional_sponsor',
    NULL,
    NULL,
    'International environmental engineering and technical sponsor collaborating on sustainability reporting and climate risk dialogues.',
    NULL,
    false,
    true,
    410
  )
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  category = EXCLUDED.category,
  logo_url = COALESCE(NULLIF(btrim(public.partners_sponsors.logo_url), ''), EXCLUDED.logo_url),
  website_url = COALESCE(
    NULLIF(NULLIF(btrim(public.partners_sponsors.website_url), ''), 'https://sectorfusion.com'),
    EXCLUDED.website_url
  ),
  description = EXCLUDED.description,
  featured_on_home = EXCLUDED.featured_on_home,
  is_published = EXCLUDED.is_published,
  display_order = EXCLUDED.display_order;
