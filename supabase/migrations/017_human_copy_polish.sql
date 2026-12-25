-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 017: Human Copy Polish Across Live Content Tables
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: 100% safe to re-run (--force) without side effects.
-- ============================================================================

-- 1. cms_sections: Replace robotic 'Ecosystem' eyebrow on About partners sections
UPDATE public.cms_sections
SET eyebrow = REPLACE(eyebrow, 'Ecosystem & Convening Track Record', 'Partnerships & Convening Track Record')
WHERE page_slug = 'about'
  AND section_key IN ('partners_header', 'partners_and_ecosystem')
  AND eyebrow LIKE '%Ecosystem & Convening Track Record%';

-- 2. cms_sections: Replace 'bespoke in-house capacity building' on Home Why Choose Us pillar
UPDATE public.cms_sections
SET items = REPLACE(items::text, 'bespoke in-house capacity building', 'custom in-house capacity building')::jsonb
WHERE page_slug = 'home'
  AND section_key = 'partner_reasons'
  AND items::text LIKE '%bespoke in-house capacity building%';

-- 3. partners_sponsors: Replace 'corporate ESG and reporting ecosystem.' on kpmg-ghana
UPDATE public.partners_sponsors
SET description = REPLACE(description, 'corporate ESG and reporting ecosystem.', 'corporate ESG and reporting engagements.')
WHERE slug = 'kpmg-ghana'
  AND description LIKE '%corporate ESG and reporting ecosystem.%';

-- 4. events: Replace 'curated peer networking' on esg-roundtable-breakfast-march-2026
UPDATE public.events
SET inclusions = REPLACE(inclusions::text, 'Executive breakfast and curated peer networking', 'Executive breakfast and dedicated peer networking')::jsonb
WHERE slug = 'esg-roundtable-breakfast-march-2026'
  AND inclusions::text LIKE '%curated peer networking%';
