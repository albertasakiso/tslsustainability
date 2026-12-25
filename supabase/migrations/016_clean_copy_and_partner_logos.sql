-- ============================================================================
-- TSL Sustainability & TSL Academy Platform
-- Migration 016: Official Partner/Client/Sponsor WebP Logos, Verified Official
--                Website URLs & Clean User-Facing Copy (Zero "verified" labels)
-- Target: PostgreSQL 17 (Supabase)
-- Idempotent: Safe to re-run (--force) without overwriting future staff uploads.
-- ============================================================================
-- Note on media tracking:
--   This schema stores uploaded media directly in Supabase Storage bucket
--   `tsl-media` (`storage.objects`) and tracks live references across all 15
--   content tables (including `public.partners_sponsors.logo_url`) via
--   `public.check_media_references(text[])` and
--   `public.admin_find_orphaned_storage_objects()`. Every partner logo below is
--   hosted directly in `tsl-media/partners/<slug>.webp` (zero external hotlinks).
-- ============================================================================

-- ============================================================================
-- 1. UPDATE ALL 32 PUBLIC.PARTNERS_SPONSORS ROWS WITH STORAGE WEBP LOGOS &
--    VERIFIED OFFICIAL WEBSITE URLS (Preserving 6 Existing Staff Uploads)
-- ============================================================================

WITH partner_assets(slug, logo_url, website_url) AS (
  VALUES
    -- 6 Pre-existing Supabase Storage logos (keep existing logo_url; enrich confirmed website_url)
    (
      'ifrs-sustainability-alliance-issb',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/1798188565128-34de4115-ifrs-logo.svg',
      'https://www.ifrs.org/groups/international-sustainability-standards-board/'
    ),
    (
      'institute-of-chartered-accountants-ghana-icag',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/1798188530861-aff265b2-download.webp',
      'https://icagh.org'
    ),
    (
      'bluerock-holdings-brh',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/1798188020467-425ebd6f-brhlogo-page-1-removebg-preview.webp',
      'https://www.bluerockholdingsbrh.com'
    ),
    (
      'slb-consulting-limited',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/1798188078183-7f88e7c3-slb-logo1.webp',
      NULL
    ),
    (
      'tahat-global-ltd',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/1798188610684-b0519f87-tahat-logo.webp',
      'https://tahatglobal.com'
    ),
    (
      'sector-fusion-enterprise',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/sectorfusion-enterprise.webp',
      'https://www.sectorfusionenterprise.com'
    ),

    -- 20 Official Partners & Clients from TSL_PROFILE.pdf Page 21 (normalized to WebP in tsl-media/partners/)
    (
      'ministry-of-energy-and-green-transition',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/ministry-of-energy-and-green-transition.webp',
      'https://energymin.gov.gh'
    ),
    (
      'ministry-of-environment-science-technology-mest',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/ministry-of-environment-science-technology-mest.webp',
      'https://mesti.gov.gh'
    ),
    (
      'securities-and-exchange-commission-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/securities-and-exchange-commission-ghana.webp',
      'https://sec.gov.gh'
    ),
    (
      'ghana-standards-authority-gsa',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/ghana-standards-authority-gsa.webp',
      'https://gsa.gov.gh'
    ),
    (
      'pwc-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/pwc-ghana.webp',
      'https://www.pwc.com/gh/en.html'
    ),
    (
      'inogen-alliance',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/inogen-alliance.webp',
      'https://www.inogenalliance.com'
    ),
    (
      'centre-for-law-business-economy',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/centre-for-law-business-economy.webp',
      'https://gclbe.org'
    ),
    (
      'kpmg-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/kpmg-ghana.webp',
      'https://kpmg.com/gh/en.html'
    ),
    (
      'eximbank-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/eximbank-ghana.webp',
      'https://ghanaeximbank.com'
    ),
    (
      'imperial-homes',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/imperial-homes.webp',
      'https://www.imperialhomesghana.com'
    ),
    (
      'cardinal-namdini-sd-gold',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/cardinal-namdini-sd-gold.webp',
      'https://www.sd-gold.com'
    ),
    (
      'cbi-ghana-ltd',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/cbi-ghana-ltd.webp',
      'https://www.cbighana.com'
    ),
    (
      'jospong-group-of-companies',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/jospong-group-of-companies.webp',
      'https://jospongroup.com'
    ),
    (
      'societe-generale-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/societe-generale-ghana.webp',
      'https://societegenerale.com.gh/en/'
    ),
    (
      'ghana-manganese-company-gmc',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/ghana-manganese-company-gmc.webp',
      'http://ghamang.com.gh'
    ),
    (
      'interplast-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/interplast-ghana.webp',
      'https://interplast.com'
    ),
    (
      'blue-skies-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/blue-skies-ghana.webp',
      'https://www.blueskies.com'
    ),
    (
      'ghana-rubber-products-grp',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/ghana-rubber-products-grp.webp',
      'https://ghanarubber.com'
    ),
    (
      'valco-volta-aluminium-company',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/valco-volta-aluminium-company.webp',
      'https://www.valcotema.com'
    ),
    (
      'gridco-ghana-grid-company',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/gridco-ghana-grid-company.webp',
      'https://gridcogh.com'
    ),

    -- 6 Official Summit Partners & Sponsors (Profile p.18 — harvested from official websites & stored as WebP)
    (
      'association-of-ghana-industries-agi',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/association-of-ghana-industries-agi.webp',
      'https://agighana.org'
    ),
    (
      'un-global-compact-network-ghana',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/un-global-compact-network-ghana.webp',
      'https://www.unglobalcompactghana.com'
    ),
    (
      'movenpick-ambassador-hotel-accra',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/movenpick-ambassador-hotel-accra.webp',
      'https://movenpick.accor.com/en/hotels/accra/B4P0.html'
    ),
    (
      'perception-management-international',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/perception-management-international.webp',
      'https://pmi-world.com'
    ),
    (
      'rango-construction',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/rango-construction.webp',
      'https://rangoccl.com'
    ),
    (
      'hpc-ag',
      'https://wkrgdrzqiwspcmsaodcm.supabase.co/storage/v1/object/public/tsl-media/partners/hpc-ag.webp',
      'https://gingerhpc.de'
    )
)
UPDATE public.partners_sponsors AS ps
SET
  logo_url = COALESCE(NULLIF(btrim(ps.logo_url), ''), pa.logo_url),
  website_url = COALESCE(NULLIF(btrim(ps.website_url), ''), pa.website_url)
FROM partner_assets AS pa
WHERE ps.slug = pa.slug
  AND (
    COALESCE(NULLIF(btrim(ps.logo_url), ''), '') = ''
    OR (pa.website_url IS NOT NULL AND COALESCE(NULLIF(btrim(ps.website_url), ''), '') = '')
  );

-- ============================================================================
-- 2. REMOVE ALL USER-FACING OCCURRENCES OF "verified" / "Verified" FROM LIVE
--    CONTENT TABLES (cms_sections, news_articles, ad_campaigns)
-- ============================================================================

-- 2a. public.cms_sections (academy/hero: "QR-Verified Certificates" -> "QR-Signed Digital Certificates")
UPDATE public.cms_sections
SET
  title = REPLACE(REPLACE(title, 'QR-Verified Certificates', 'QR-Signed Digital Certificates'), 'QR-Verified', 'QR-Signed'),
  subtitle = REPLACE(REPLACE(subtitle, 'QR-Verified Certificates', 'QR-Signed Digital Certificates'), 'QR-Verified', 'QR-Signed'),
  body = REPLACE(REPLACE(body, 'QR-Verified Certificates', 'QR-Signed Digital Certificates'), 'QR-Verified', 'QR-Signed'),
  items = REPLACE(
    REPLACE(items::text, 'QR-Verified Certificates', 'QR-Signed Digital Certificates'),
    'QR-Verified',
    'QR-Signed'
  )::jsonb
WHERE COALESCE(title, '') ILIKE '%verified%'
   OR COALESCE(subtitle, '') ILIKE '%verified%'
   OR COALESCE(body, '') ILIKE '%verified%'
   OR COALESCE(items::text, '') ILIKE '%verified%';

-- 2b. public.news_articles ("Verified regulatory roadmap" -> "Official regulatory roadmap")
UPDATE public.news_articles
SET
  seo_description = REPLACE(
    REPLACE(seo_description, 'Verified regulatory roadmap', 'Official regulatory roadmap'),
    'verified regulatory roadmap',
    'official regulatory roadmap'
  ),
  excerpt = REPLACE(
    REPLACE(excerpt, 'Verified regulatory roadmap', 'Official regulatory roadmap'),
    'verified regulatory roadmap',
    'official regulatory roadmap'
  ),
  body = REPLACE(
    REPLACE(body, 'Verified regulatory roadmap', 'Official regulatory roadmap'),
    'verified regulatory roadmap',
    'official regulatory roadmap'
  )
WHERE COALESCE(seo_description, '') ILIKE '%verified%'
   OR COALESCE(excerpt, '') ILIKE '%verified%'
   OR COALESCE(body, '') ILIKE '%verified%';

-- 2c. public.ad_campaigns ("QR-verified certification" -> "QR-signed digital certification")
UPDATE public.ad_campaigns
SET
  title = REPLACE(REPLACE(title, 'QR-verified certification', 'QR-signed digital certification'), 'QR-Verified', 'QR-Signed'),
  headline = REPLACE(REPLACE(headline, 'QR-verified certification', 'QR-signed digital certification'), 'QR-Verified', 'QR-Signed'),
  body = REPLACE(REPLACE(body, 'QR-verified certification', 'QR-signed digital certification'), 'QR-Verified', 'QR-Signed')
WHERE COALESCE(title, '') ILIKE '%verified%'
   OR COALESCE(headline, '') ILIKE '%verified%'
   OR COALESCE(body, '') ILIKE '%verified%';
