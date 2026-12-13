-- ============================================================================
-- TSL Sustainability & TSL Academy
-- Migration 006: Supabase Storage Media Bucket (`tsl-media`) & RLS Policies
-- ============================================================================
-- Creates the public `tsl-media` Storage bucket for WebP-optimized website,
-- academy, event, news, gallery, badge/certificate, and ad media assets.
-- Follows Supabase Storage RLS rules:
--   - Public read (`SELECT`) for `anon` and `authenticated`
--   - Staff write (`INSERT`, `UPDATE`, `DELETE`) for authenticated staff roles
--     so `upsert: true` uploads and media replacements succeed seamlessly.
-- ============================================================================

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'tsl-media',
  'tsl-media',
  true,
  15728640,
  ARRAY[
    'image/webp',
    'image/jpeg',
    'image/png',
    'image/avif',
    'image/svg+xml',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  name               = EXCLUDED.name,
  public             = EXCLUDED.public,
  file_size_limit    = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read access for published TSL media assets
DROP POLICY IF EXISTS "tsl_media_public_select" ON storage.objects;
CREATE POLICY "tsl_media_public_select"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'tsl-media');

-- Authenticated staff upload access
DROP POLICY IF EXISTS "tsl_media_staff_insert" ON storage.objects;
CREATE POLICY "tsl_media_staff_insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'tsl-media'
    AND (
      SELECT private.has_any_role(
        ARRAY[
          'super_admin',
          'admin',
          'content_manager',
          'event_coordinator',
          'marketing_officer'
        ]
      )
    )
  );

-- Authenticated staff update/upsert access (required for storage `upsert: true`)
DROP POLICY IF EXISTS "tsl_media_staff_update" ON storage.objects;
CREATE POLICY "tsl_media_staff_update"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'tsl-media'
    AND (
      SELECT private.has_any_role(
        ARRAY[
          'super_admin',
          'admin',
          'content_manager',
          'event_coordinator',
          'marketing_officer'
        ]
      )
    )
  )
  WITH CHECK (
    bucket_id = 'tsl-media'
    AND (
      SELECT private.has_any_role(
        ARRAY[
          'super_admin',
          'admin',
          'content_manager',
          'event_coordinator',
          'marketing_officer'
        ]
      )
    )
  );

-- Authenticated staff delete access
DROP POLICY IF EXISTS "tsl_media_staff_delete" ON storage.objects;
CREATE POLICY "tsl_media_staff_delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'tsl-media'
    AND (
      SELECT private.has_any_role(
        ARRAY[
          'super_admin',
          'admin',
          'content_manager',
          'event_coordinator',
          'marketing_officer'
        ]
      )
    )
  );
