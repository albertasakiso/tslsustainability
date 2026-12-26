/**
 * TSL Sustainability & TSL Academy — Supabase Database Type Definitions (Initial Scaffold)
 *
 * Mirrors the PostgreSQL schema defined in supabase/migrations/001_initial_schema.sql,
 * 002_rls_and_indexes.sql, and 003_hybrid_search_and_rpcs.sql.
 * Can be regenerated directly from live DB via:
 *   npx supabase gen types typescript --project-id wkrgdrzqiwspcmsaodcm > src/lib/database.types.ts
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'content_manager'
  | 'event_coordinator'
  | 'finance_officer'
  | 'marketing_officer'
  | 'viewer'
  | 'member';

export type AccessibilityFeedbackStatus =
  | 'new'
  | 'in_progress'
  | 'resolved'
  | 'archived';

export type AuditAuthAction =
  | 'sign_in'
  | 'password_changed'
  | 'password_reset_requested'
  | 'role_changed'
  | 'user_invited'
  | 'user_deactivated'
  | 'bulk_action';

export type DeliveryMode = 'in_person' | 'virtual' | 'hybrid';
export type EventStatus =
  | 'draft'
  | 'published'
  | 'registration_open'
  | 'sold_out'
  | 'completed'
  | 'cancelled';
export type BookingType = 'individual' | 'group';
export type AttendanceMode = 'in_person' | 'virtual';
export type PaymentStatus =
  | 'pending'
  | 'paid'
  | 'partially_paid'
  | 'refunded'
  | 'waived'
  | 'failed';
export type RegistrationStatus = 'pending' | 'confirmed' | 'cancelled' | 'attended';
export type PaymentProviderKey =
  | 'paystack'
  | 'stripe'
  | 'hubtel'
  | 'flutterwave'
  | 'bank_transfer';
export type AdPlacement =
  | 'announcement_bar'
  | 'hero_spotlight'
  | 'slide_in_card'
  | 'modal_offer'
  | 'inline_banner';
export type AdThemeVariant = 'emerald' | 'gold' | 'slate' | 'urgent';
export type InquiryType =
  | 'general'
  | 'academy_training'
  | 'esg_advisory'
  | 'assurance'
  | 'event_sponsorship'
  | 'callback';
export type InquiryStatus = 'new' | 'in_progress' | 'resolved' | 'archived';
export type NotificationTemplateChannel = 'email' | 'sms';
export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'paid'
  | 'partially_paid'
  | 'overdue'
  | 'void';
export type PartnerSponsorCategory =
  | 'strategic_partner'
  | 'regulatory_partner'
  | 'training_partner'
  | 'client'
  | 'platinum_sponsor'
  | 'gold_sponsor'
  | 'silver_sponsor'
  | 'institutional_sponsor'
  | 'media_partner';
export type BadgePresetStandard =
  | 'cr80_pvc_landscape'
  | 'cr80_pvc_portrait'
  | 'iso_a6_summit'
  | 'thermal_4x6'
  | 'conference_4x3'
  | 'conference_90x125'
  | 'thermal_label_62x100'
  | 'custom';
export type BadgePrintMode = 'thermal_single' | 'pvc_direct' | 'a4_sheet_cropmarks';
export type CertificateLayoutStyle =
  | 'classic_institutional'
  | 'modern_executive'
  | 'gold_seal_summit'
  | 'minimal_academic';
export type AnalyticsEventType =
  | 'page_view'
  | 'cta_click'
  | 'form_open'
  | 'form_submit'
  | 'registration_started'
  | 'registration_completed'
  | 'payment_completed'
  | 'search'
  | 'outbound_click';
export type TrafficSource =
  | 'organic_search'
  | 'ai_search'
  | 'direct'
  | 'social'
  | 'referral'
  | 'campaign';
export type WebVitalMetricName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';
export type WebVitalRating = 'good' | 'needs-improvement' | 'poor';
export type CreditNotePolicyTier =
  | 'full_refund'
  | 'partial_refund'
  | 'duplicate_charge'
  | 'deducted_not_reflected'
  | 'event_cancelled'
  | 'goodwill'
  | 'other';
export type CreditNoteStatus = 'draft' | 'issued' | 'refunded' | 'void';
export type PaymentChallengeType =
  | 'deducted_not_reflected'
  | 'duplicate_charge'
  | 'refund_request'
  | 'partial_mismatch'
  | 'wrong_amount'
  | 'bank_transfer_uncredited'
  | 'chargeback_dispute'
  | 'other';
export type PaymentChallengeStatus =
  | 'open'
  | 'investigating'
  | 'awaiting_gateway'
  | 'approved_for_refund'
  | 'reconciled_paid'
  | 'refunded'
  | 'rejected'
  | 'closed';
export type PaymentChallengePriority = 'normal' | 'high' | 'urgent';
export type PaymentWebhookEventStatus = 'received' | 'processed' | 'ignored' | 'failed';
export type EventWaitlistStatus = 'waiting' | 'promoted' | 'registered' | 'expired' | 'cancelled';
export type PromoCodeDiscountType = 'percent' | 'fixed';
export type NewsletterEditionType =
  | 'monthly_briefing'
  | 'regulatory_alert'
  | 'academy_digest'
  | 'summit_update'
  | 'special_report';
export type NewsletterTargetAudience =
  | 'all_subscribers'
  | 'academy_alumni'
  | 'corporate_clients'
  | 'event_attendees'
  | 'custom_tags';
export type NewsletterIssueStatus =
  | 'draft'
  | 'scheduled'
  | 'sending'
  | 'sent'
  | 'archived';
export type PaymentTerms = 'immediate' | 'net_15' | 'net_30';
export type PoApprovalStatus = 'not_required' | 'pending_review' | 'approved' | 'rejected';
export type CourseMaterialType =
  | 'slides'
  | 'workbook'
  | 'template'
  | 'checklist'
  | 'recording_link'
  | 'reference';
export type CertificateFontPairing =
  | 'institutional_serif'
  | 'executive_sans'
  | 'academic_classic';
export type CertificateStampMode = 'svg_seal' | 'uploaded_stamp' | 'none';
export type AuditLogCategory =
  | 'auth'
  | 'payment'
  | 'sms'
  | 'email'
  | 'fraud'
  | 'security'
  | 'config'
  | 'admin'
  | 'cms'
  | 'events'
  | 'compliance'
  | 'system';
export type AuditLogSeverity = 'info' | 'warning' | 'high' | 'critical';
export type PaymentTransactionFraudStatus = 'clear' | 'flagged' | 'blocked' | 'reviewed';
export type SmsDispatchStatus = 'sent' | 'blocked' | 'failed' | 'test';
export type TurnstileEnforcementMode = 'deferred_svg_only' | 'auto_when_configured';
export type QrLinkTargetType = 'event' | 'academy_program';
export type PaymentReceiptSource =
  | 'gateway'
  | 'bank_transfer'
  | 'mobile_money'
  | 'manual_support'
  | 'cash'
  | 'cheque'
  | 'waived';
export type PaymentReceiptStatus = 'issued' | 'void';
export type AdminNotificationCategory =
  | 'registration'
  | 'payment'
  | 'dispute'
  | 'inquiry'
  | 'career'
  | 'attendance'
  | 'receipt'
  | 'compliance'
  | 'system';
export type AdminNotificationSeverity = 'info' | 'success' | 'warning' | 'urgent';

export interface Database {
  public: {
    Tables: {
      user_profiles: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone: string | null;
          organization: string | null;
          job_title: string | null;
          department: string | null;
          role: UserRole;
          avatar_url: string | null;
          is_active: boolean;
          last_sign_in_at: string | null;
          must_change_password: boolean;
          mfa_enrolled: boolean;
          invited_by: string | null;
          invited_at: string | null;
          deactivated_at: string | null;
          deactivated_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name: string;
          email: string;
          phone?: string | null;
          organization?: string | null;
          job_title?: string | null;
          department?: string | null;
          role?: UserRole;
          avatar_url?: string | null;
          is_active?: boolean;
          last_sign_in_at?: string | null;
          must_change_password?: boolean;
          mfa_enrolled?: boolean;
          invited_by?: string | null;
          invited_at?: string | null;
          deactivated_at?: string | null;
          deactivated_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          phone?: string | null;
          organization?: string | null;
          job_title?: string | null;
          department?: string | null;
          role?: UserRole;
          avatar_url?: string | null;
          is_active?: boolean;
          last_sign_in_at?: string | null;
          must_change_password?: boolean;
          mfa_enrolled?: boolean;
          invited_by?: string | null;
          invited_at?: string | null;
          deactivated_at?: string | null;
          deactivated_reason?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      roles: {
        Row: {
          role: UserRole;
          display_name: string;
          description: string | null;
          rank: number;
          is_staff: boolean;
          created_at: string;
        };
        Insert: {
          role: UserRole;
          display_name: string;
          description?: string | null;
          rank?: number;
          is_staff?: boolean;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['roles']['Insert']>;
        Relationships: [];
      };
      role_permissions: {
        Row: {
          id: string;
          role: UserRole;
          permission: string;
          description: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          role: UserRole;
          permission: string;
          description?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['role_permissions']['Insert']>;
        Relationships: [];
      };
      site_settings: {
        Row: {
          id: string;
          singleton_key: string;
          org_name: string;
          tagline: string | null;
          logo_url: string | null;
          dark_logo_url: string | null;
          primary_email: string | null;
          support_phone: string | null;
          secondary_phone: string | null;
          tertiary_phone: string | null;
          address: string | null;
          ghana_post_gps: string | null;
          contact_display_config: Json;
          social_links: Json;
          nav_items: Json;
          footer_columns: Json;
          seo_defaults: Json;
          maintenance_mode: boolean;
          maintenance_title: string | null;
          maintenance_message: string | null;
          maintenance_scheduled_start: string | null;
          maintenance_scheduled_end: string | null;
          downtime_banner_active: boolean;
          downtime_banner_text: string | null;
          org_tin?: string | null;
          tax_config?: Json;
          fx_usd_rate?: number;
          fx_auto_sync_enabled?: boolean;
          fx_locked_manual?: boolean;
          fx_last_synced_at?: string | null;
          fx_source_label?: string;
          company_profile_pdf_url?: string | null;
          mfa_required_roles?: string[];
          refund_policy_config?: Json;
          alert_webhook_config?: Json;
          offsite_backup_config?: Json;
          settlement_accounts_config?: Json;
          badge_branding_config?: Json;
          updated_at: string;
        };
        Insert: {
          id?: string;
          singleton_key?: string;
          org_name: string;
          tagline?: string | null;
          logo_url?: string | null;
          dark_logo_url?: string | null;
          primary_email?: string | null;
          support_phone?: string | null;
          secondary_phone?: string | null;
          tertiary_phone?: string | null;
          address?: string | null;
          ghana_post_gps?: string | null;
          contact_display_config?: Json;
          social_links?: Json;
          nav_items?: Json;
          footer_columns?: Json;
          seo_defaults?: Json;
          maintenance_mode?: boolean;
          maintenance_title?: string | null;
          maintenance_message?: string | null;
          maintenance_scheduled_start?: string | null;
          maintenance_scheduled_end?: string | null;
          downtime_banner_active?: boolean;
          downtime_banner_text?: string | null;
          org_tin?: string | null;
          tax_config?: Json;
          fx_usd_rate?: number;
          fx_auto_sync_enabled?: boolean;
          fx_locked_manual?: boolean;
          fx_last_synced_at?: string | null;
          fx_source_label?: string;
          company_profile_pdf_url?: string | null;
          mfa_required_roles?: string[];
          refund_policy_config?: Json;
          alert_webhook_config?: Json;
          offsite_backup_config?: Json;
          settlement_accounts_config?: Json;
          badge_branding_config?: Json;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['site_settings']['Insert']>;
        Relationships: [];
      };
      cms_sections: {
        Row: {
          id: string;
          page_slug: string;
          section_key: string;
          title: string | null;
          subtitle: string | null;
          eyebrow: string | null;
          body: string | null;
          cta_primary_label: string | null;
          cta_primary_url: string | null;
          cta_secondary_label: string | null;
          cta_secondary_url: string | null;
          media_url: string | null;
          media_alt: string | null;
          items: Json;
          sort_order: number;
          is_published: boolean;
          updated_at: string;
        };
        Insert: {
          id?: string;
          page_slug: string;
          section_key: string;
          title?: string | null;
          subtitle?: string | null;
          eyebrow?: string | null;
          body?: string | null;
          cta_primary_label?: string | null;
          cta_primary_url?: string | null;
          cta_secondary_label?: string | null;
          cta_secondary_url?: string | null;
          media_url?: string | null;
          media_alt?: string | null;
          items?: Json;
          sort_order?: number;
          is_published?: boolean;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['cms_sections']['Insert']>;
        Relationships: [];
      };
      services: {
        Row: {
          id: string;
          slug: string;
          title: string;
          category: string | null;
          summary: string | null;
          description: string | null;
          deliverables: Json;
          target_audience: string | null;
          standard_framework: string | null;
          icon_name: string | null;
          cover_image_url: string | null;
          sort_order: number;
          is_featured: boolean;
          is_published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          category?: string | null;
          summary?: string | null;
          description?: string | null;
          deliverables?: Json;
          target_audience?: string | null;
          standard_framework?: string | null;
          icon_name?: string | null;
          cover_image_url?: string | null;
          sort_order?: number;
          is_featured?: boolean;
          is_published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['services']['Insert']>;
        Relationships: [];
      };
      academy_programs: {
        Row: {
          id: string;
          slug: string;
          code: string | null;
          title: string;
          subtitle: string | null;
          category: string | null;
          delivery_mode: DeliveryMode;
          duration_label: string | null;
          target_audience: string | null;
          summary: string | null;
          overview: string | null;
          curriculum: Json;
          learning_outcomes: Json;
          facilitators: Json;
          brochure_url: string | null;
          standard_fee: number | null;
          currency: string;
          cpd_credits: string | null;
          cover_image_url: string | null;
          is_featured: boolean;
          is_published: boolean;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          code?: string | null;
          title: string;
          subtitle?: string | null;
          category?: string | null;
          delivery_mode?: DeliveryMode;
          duration_label?: string | null;
          target_audience?: string | null;
          summary?: string | null;
          overview?: string | null;
          curriculum?: Json;
          learning_outcomes?: Json;
          facilitators?: Json;
          brochure_url?: string | null;
          standard_fee?: number | null;
          currency?: string;
          cpd_credits?: string | null;
          cover_image_url?: string | null;
          is_featured?: boolean;
          is_published?: boolean;
          sort_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['academy_programs']['Insert']>;
        Relationships: [];
      };
      badge_templates: {
        Row: {
          id: string;
          name: string;
          description: string | null;
          orientation: 'portrait' | 'landscape';
          width_mm: number | null;
          height_mm: number | null;
          primary_color: string | null;
          accent_color: string | null;
          background_color: string | null;
          logo_url: string | null;
          show_qr: boolean;
          show_photo: boolean;
          show_organization: boolean;
          show_role_ribbon: boolean;
          preset_standard?: string;
          print_mode?: string;
          show_role_band?: boolean;
          show_checkin_pin?: boolean;
          show_sponsors_strip?: boolean;
          show_lanyard_slot?: boolean;
          role_colors?: Json;
          event_type?: string | null;
          custom_fields: Json;
          layout_config: Json;
          is_default: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          description?: string | null;
          orientation?: 'portrait' | 'landscape';
          width_mm?: number | null;
          height_mm?: number | null;
          primary_color?: string | null;
          accent_color?: string | null;
          background_color?: string | null;
          logo_url?: string | null;
          show_qr?: boolean;
          show_photo?: boolean;
          show_organization?: boolean;
          show_role_ribbon?: boolean;
          preset_standard?: string;
          print_mode?: string;
          show_role_band?: boolean;
          show_checkin_pin?: boolean;
          show_sponsors_strip?: boolean;
          show_lanyard_slot?: boolean;
          role_colors?: Json;
          event_type?: string | null;
          custom_fields?: Json;
          layout_config?: Json;
          is_default?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['badge_templates']['Insert']>;
        Relationships: [];
      };
      certificate_templates: {
        Row: {
          id: string;
          name: string;
          program_type: string | null;
          event_type: string;
          layout_style: string;
          description: string | null;
          orientation: 'landscape' | 'portrait';
          primary_color: string | null;
          secondary_color: string | null;
          accent_color: string | null;
          border_style: string | null;
          background_pattern: string | null;
          background_image_url: string | null;
          logo_url: string | null;
          partner_logo_url: string | null;
          title_text: string | null;
          subtitle_text: string | null;
          body_template: string | null;
          footer_note: string | null;
          cpd_hours_label: string | null;
          seal_text: string | null;
          show_seal: boolean;
          show_qr: boolean;
          show_border: boolean;
          enable_digital_signatures: boolean;
          signatories: Json;
          show_qr_verification: boolean;
          layout_config: Json;
          serial_prefix?: string;
          accreditation_code?: string | null;
          validity_years?: number | null;
          font_pairing?: CertificateFontPairing;
          stamp_mode?: CertificateStampMode;
          stamp_image_url?: string | null;
          watermark_enabled?: boolean;
          watermark_image_url?: string | null;
          watermark_opacity?: number;
          partner_branding_config?: Json;
          is_default: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          program_type?: string | null;
          event_type?: string;
          layout_style?: string;
          description?: string | null;
          orientation?: 'landscape' | 'portrait';
          primary_color?: string | null;
          secondary_color?: string | null;
          accent_color?: string | null;
          border_style?: string | null;
          background_pattern?: string | null;
          background_image_url?: string | null;
          logo_url?: string | null;
          partner_logo_url?: string | null;
          title_text?: string | null;
          subtitle_text?: string | null;
          body_template?: string | null;
          footer_note?: string | null;
          cpd_hours_label?: string | null;
          seal_text?: string | null;
          show_seal?: boolean;
          show_qr?: boolean;
          show_border?: boolean;
          enable_digital_signatures?: boolean;
          signatories?: Json;
          show_qr_verification?: boolean;
          layout_config?: Json;
          serial_prefix?: string;
          accreditation_code?: string | null;
          validity_years?: number | null;
          font_pairing?: CertificateFontPairing;
          stamp_mode?: CertificateStampMode;
          stamp_image_url?: string | null;
          watermark_enabled?: boolean;
          watermark_image_url?: string | null;
          watermark_opacity?: number;
          partner_branding_config?: Json;
          is_default?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['certificate_templates']['Insert']>;
        Relationships: [];
      };
      events: {
        Row: {
          id: string;
          slug: string;
          program_id: string | null;
          title: string;
          subtitle: string | null;
          category: string | null;
          delivery_mode: DeliveryMode;
          start_date: string;
          end_date: string;
          registration_deadline: string | null;
          timezone: string;
          location_name: string | null;
          location_address: string | null;
          virtual_meeting_url: string | null;
          summary: string | null;
          description: string | null;
          agenda: Json;
          speakers: Json;
          inclusions: Json;
          capacity: number | null;
          registered_count: number;
          regular_price: number | null;
          early_bird_price: number | null;
          early_bird_deadline: string | null;
          group_discount_min_qty: number;
          group_discount_percent: number;
          currency: string;
          cover_image_url: string | null;
          partner_logos: Json;
          contact_email: string | null;
          contact_phones: Json;
          badge_template_id: string | null;
          certificate_template_id: string | null;
          status: EventStatus;
          is_featured: boolean;
          require_payment: boolean;
          online_payment_enabled: boolean;
          allowed_payment_providers: string[] | null;
          payment_instructions: string | null;
          require_feedback_for_certificate?: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          program_id?: string | null;
          title: string;
          subtitle?: string | null;
          category?: string | null;
          delivery_mode?: DeliveryMode;
          start_date: string;
          end_date: string;
          registration_deadline?: string | null;
          timezone?: string;
          location_name?: string | null;
          location_address?: string | null;
          virtual_meeting_url?: string | null;
          summary?: string | null;
          description?: string | null;
          agenda?: Json;
          speakers?: Json;
          inclusions?: Json;
          capacity?: number | null;
          registered_count?: number;
          regular_price?: number | null;
          early_bird_price?: number | null;
          early_bird_deadline?: string | null;
          group_discount_min_qty?: number;
          group_discount_percent?: number;
          currency?: string;
          cover_image_url?: string | null;
          partner_logos?: Json;
          contact_email?: string | null;
          contact_phones?: Json;
          badge_template_id?: string | null;
          certificate_template_id?: string | null;
          status?: EventStatus;
          is_featured?: boolean;
          require_payment?: boolean;
          online_payment_enabled?: boolean;
          allowed_payment_providers?: string[] | null;
          payment_instructions?: string | null;
          require_feedback_for_certificate?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['events']['Insert']>;
        Relationships: [];
      };
      event_registrations: {
        Row: {
          id: string;
          registration_code: string;
          event_id: string;
          booking_type: BookingType;
          primary_contact_name: string;
          primary_contact_email: string;
          primary_contact_phone: string | null;
          organization: string | null;
          job_title: string | null;
          attendance_mode: AttendanceMode;
          participant_count: number;
          unit_price: number | null;
          discount_amount: number;
          promo_code?: string | null;
          promo_discount_amount?: number;
          total_amount: number | null;
          currency: string;
          payment_status: PaymentStatus;
          payment_provider: string | null;
          payment_reference: string | null;
          invoice_number: string | null;
          po_number?: string | null;
          po_document_url?: string | null;
          payment_terms?: PaymentTerms;
          status: RegistrationStatus;
          marketing_opt_in: boolean;
          sms_opt_in: boolean;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          registration_code: string;
          event_id: string;
          booking_type?: BookingType;
          primary_contact_name: string;
          primary_contact_email: string;
          primary_contact_phone?: string | null;
          organization?: string | null;
          job_title?: string | null;
          attendance_mode?: AttendanceMode;
          participant_count?: number;
          unit_price?: number | null;
          discount_amount?: number;
          promo_code?: string | null;
          promo_discount_amount?: number;
          total_amount?: number | null;
          currency?: string;
          payment_status?: PaymentStatus;
          payment_provider?: string | null;
          payment_reference?: string | null;
          invoice_number?: string | null;
          po_number?: string | null;
          po_document_url?: string | null;
          payment_terms?: PaymentTerms;
          status?: RegistrationStatus;
          marketing_opt_in?: boolean;
          sms_opt_in?: boolean;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['event_registrations']['Insert']>;
        Relationships: [];
      };
      registration_attendees: {
        Row: {
          id: string;
          registration_id: string;
          event_id: string;
          full_name: string;
          email: string | null;
          phone: string | null;
          organization: string | null;
          job_title: string | null;
          dietary_requirements: string | null;
          ticket_qr_code: string;
          checkin_pin: string;
          badge_printed: boolean;
          badge_printed_at: string | null;
          badge_print_requested: boolean;
          badge_print_requested_at: string | null;
          attendee_role: 'delegate' | 'speaker' | 'vip' | 'sponsor' | 'faculty' | 'staff' | 'media';
          checkin_source: 'staff' | 'self_qr' | 'self_qr_walkin' | 'feature_phone';
          checked_in: boolean;
          checked_in_at: string | null;
          certificate_issued: boolean;
          certificate_code: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          registration_id: string;
          event_id: string;
          full_name: string;
          email?: string | null;
          phone?: string | null;
          organization?: string | null;
          job_title?: string | null;
          dietary_requirements?: string | null;
          ticket_qr_code: string;
          checkin_pin?: string;
          badge_printed?: boolean;
          badge_printed_at?: string | null;
          badge_print_requested?: boolean;
          badge_print_requested_at?: string | null;
          attendee_role?: 'delegate' | 'speaker' | 'vip' | 'sponsor' | 'faculty' | 'staff' | 'media';
          checkin_source?: 'staff' | 'self_qr' | 'self_qr_walkin' | 'feature_phone';
          checked_in?: boolean;
          checked_in_at?: string | null;
          certificate_issued?: boolean;
          certificate_code?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['registration_attendees']['Insert']>;
        Relationships: [];
      };
      attendance_logs: {
        Row: {
          id: string;
          event_id: string;
          attendee_id: string;
          session_label: string;
          action: 'check_in' | 'check_out';
          method: 'qr_scan' | 'manual' | 'self_qr' | 'self_qr_walkin';
          scanned_by: string | null;
          notes: string | null;
          recorded_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          attendee_id: string;
          session_label?: string;
          action?: 'check_in' | 'check_out';
          method?: 'qr_scan' | 'manual' | 'self_qr' | 'self_qr_walkin';
          scanned_by?: string | null;
          notes?: string | null;
          recorded_at?: string;
        };
        Update: Partial<Database['public']['Tables']['attendance_logs']['Insert']>;
        Relationships: [];
      };
      issued_certificates: {
        Row: {
          id: string;
          certificate_code: string;
          event_id: string | null;
          program_id: string | null;
          attendee_id: string | null;
          template_id: string | null;
          recipient_name: string;
          recipient_email: string | null;
          organization: string | null;
          program_title: string;
          completion_date: string | null;
          issue_date: string;
          valid_until?: string | null;
          status: 'valid' | 'revoked';
          rendered_metadata: Json;
          template_snapshot?: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          certificate_code: string;
          event_id?: string | null;
          program_id?: string | null;
          attendee_id?: string | null;
          template_id?: string | null;
          recipient_name: string;
          recipient_email?: string | null;
          organization?: string | null;
          program_title: string;
          completion_date?: string | null;
          issue_date?: string;
          valid_until?: string | null;
          status?: 'valid' | 'revoked';
          rendered_metadata?: Json;
          template_snapshot?: Json | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['issued_certificates']['Insert']>;
        Relationships: [];
      };
      payment_providers: {
        Row: {
          id: string;
          provider_key: PaymentProviderKey;
          display_name: string;
          description: string | null;
          supported_currencies: Json;
          supported_methods: Json;
          is_active: boolean;
          is_default: boolean;
          mode: 'sandbox' | 'live';
          public_config: Json;
          secret_config: Json;
          last_tested_at: string | null;
          last_test_status: string | null;
          last_test_message: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          provider_key: PaymentProviderKey;
          display_name: string;
          description?: string | null;
          supported_currencies?: Json;
          supported_methods?: Json;
          is_active?: boolean;
          is_default?: boolean;
          mode?: 'sandbox' | 'live';
          public_config?: Json;
          secret_config?: Json;
          last_tested_at?: string | null;
          last_test_status?: string | null;
          last_test_message?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_providers']['Insert']>;
        Relationships: [];
      };
      payment_transactions: {
        Row: {
          id: string;
          registration_id: string | null;
          provider_key: string;
          external_reference: string | null;
          amount: number;
          currency: string;
          status: 'initiated' | 'pending' | 'succeeded' | 'failed' | 'refunded';
          payer_email: string | null;
          payer_name: string | null;
          raw_payload: Json;
          verified_at: string | null;
          idempotency_key?: string | null;
          gateway_transaction_id?: string | null;
          gateway_mode?: 'sandbox' | 'live' | null;
          client_ip_hash?: string | null;
          risk_score?: number;
          risk_flags?: Json;
          fraud_status?: PaymentTransactionFraudStatus;
          reconciled_by?: string | null;
          expires_at?: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          registration_id?: string | null;
          provider_key: string;
          external_reference?: string | null;
          amount: number;
          currency?: string;
          status?: 'initiated' | 'pending' | 'succeeded' | 'failed' | 'refunded';
          payer_email?: string | null;
          payer_name?: string | null;
          raw_payload?: Json;
          verified_at?: string | null;
          idempotency_key?: string | null;
          gateway_transaction_id?: string | null;
          gateway_mode?: 'sandbox' | 'live' | null;
          client_ip_hash?: string | null;
          risk_score?: number;
          risk_flags?: Json;
          fraud_status?: PaymentTransactionFraudStatus;
          reconciled_by?: string | null;
          expires_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_transactions']['Insert']>;
        Relationships: [];
      };
      notification_providers: {
        Row: {
          id: string;
          channel: 'email' | 'sms';
          provider_key: string;
          display_name: string;
          description: string | null;
          is_active: boolean;
          is_default: boolean;
          public_config: Json;
          secret_config: Json;
          sender_name: string | null;
          sender_address_or_id: string | null;
          last_tested_at: string | null;
          last_test_status: string | null;
          last_test_message: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          channel: 'email' | 'sms';
          provider_key: string;
          display_name: string;
          description?: string | null;
          is_active?: boolean;
          is_default?: boolean;
          public_config?: Json;
          secret_config?: Json;
          sender_name?: string | null;
          sender_address_or_id?: string | null;
          last_tested_at?: string | null;
          last_test_status?: string | null;
          last_test_message?: string | null;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['notification_providers']['Insert']>;
        Relationships: [];
      };
      contacts: {
        Row: {
          id: string;
          full_name: string;
          email: string | null;
          phone: string | null;
          organization: string | null;
          job_title: string | null;
          source:
            | 'event_registration'
            | 'academy_inquiry'
            | 'newsletter'
            | 'manual_import'
            | 'contact_form';
          tags: string[];
          events_attended_count: number;
          email_opt_in: boolean;
          sms_opt_in: boolean;
          last_engaged_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          full_name: string;
          email?: string | null;
          phone?: string | null;
          organization?: string | null;
          job_title?: string | null;
          source?:
            | 'event_registration'
            | 'academy_inquiry'
            | 'newsletter'
            | 'manual_import'
            | 'contact_form';
          tags?: string[];
          events_attended_count?: number;
          email_opt_in?: boolean;
          sms_opt_in?: boolean;
          last_engaged_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['contacts']['Insert']>;
        Relationships: [];
      };
      marketing_campaigns: {
        Row: {
          id: string;
          title: string;
          channel: 'email' | 'sms' | 'both';
          subject: string | null;
          body_template: string;
          target_event_id: string | null;
          target_tags: string[];
          target_source: string | null;
          status: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
          scheduled_at: string | null;
          sent_at: string | null;
          recipient_count: number;
          delivered_count: number;
          failed_count: number;
          resume_cursor?: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          channel: 'email' | 'sms' | 'both';
          subject?: string | null;
          body_template: string;
          target_event_id?: string | null;
          target_tags?: string[];
          target_source?: string | null;
          status?: 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';
          scheduled_at?: string | null;
          sent_at?: string | null;
          recipient_count?: number;
          delivered_count?: number;
          failed_count?: number;
          resume_cursor?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['marketing_campaigns']['Insert']>;
        Relationships: [];
      };
      campaign_deliveries: {
        Row: {
          id: string;
          campaign_id: string;
          contact_id: string | null;
          channel: 'email' | 'sms';
          recipient_address: string;
          provider_key: string | null;
          status: 'queued' | 'sent' | 'delivered' | 'failed' | 'test';
          provider_message_id: string | null;
          error_message: string | null;
          sent_at: string;
        };
        Insert: {
          id?: string;
          campaign_id: string;
          contact_id?: string | null;
          channel: 'email' | 'sms';
          recipient_address: string;
          provider_key?: string | null;
          status?: 'queued' | 'sent' | 'delivered' | 'failed' | 'test';
          provider_message_id?: string | null;
          error_message?: string | null;
          sent_at?: string;
        };
        Update: Partial<Database['public']['Tables']['campaign_deliveries']['Insert']>;
        Relationships: [];
      };
      ad_campaigns: {
        Row: {
          id: string;
          title: string;
          slug: string;
          placement: AdPlacement;
          headline: string;
          subheadline: string | null;
          body: string | null;
          badge_text: string | null;
          cta_label: string | null;
          cta_url: string | null;
          event_id: string | null;
          image_url: string | null;
          theme_variant: AdThemeVariant;
          countdown_end: string | null;
          target_pages: string[];
          priority: number;
          starts_at: string | null;
          ends_at: string | null;
          is_active: boolean;
          impressions_count: number;
          clicks_count: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          title: string;
          slug: string;
          placement: AdPlacement;
          headline: string;
          subheadline?: string | null;
          body?: string | null;
          badge_text?: string | null;
          cta_label?: string | null;
          cta_url?: string | null;
          event_id?: string | null;
          image_url?: string | null;
          theme_variant?: AdThemeVariant;
          countdown_end?: string | null;
          target_pages?: string[];
          priority?: number;
          starts_at?: string | null;
          ends_at?: string | null;
          is_active?: boolean;
          impressions_count?: number;
          clicks_count?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['ad_campaigns']['Insert']>;
        Relationships: [];
      };
      news_articles: {
        Row: {
          id: string;
          slug: string;
          title: string;
          excerpt: string | null;
          body: string | null;
          category: string | null;
          author_name: string | null;
          author_role: string | null;
          cover_image_url: string | null;
          cover_image_alt: string | null;
          tags: string[];
          is_featured: boolean;
          is_published: boolean;
          published_at: string | null;
          seo_title: string | null;
          seo_description: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          excerpt?: string | null;
          body?: string | null;
          category?: string | null;
          author_name?: string | null;
          author_role?: string | null;
          cover_image_url?: string | null;
          cover_image_alt?: string | null;
          tags?: string[];
          is_featured?: boolean;
          is_published?: boolean;
          published_at?: string | null;
          seo_title?: string | null;
          seo_description?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['news_articles']['Insert']>;
        Relationships: [];
      };
      gallery_albums: {
        Row: {
          id: string;
          slug: string;
          title: string;
          description: string | null;
          event_date: string | null;
          location: string | null;
          category: string | null;
          cover_image_url: string | null;
          is_published: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          description?: string | null;
          event_date?: string | null;
          location?: string | null;
          category?: string | null;
          cover_image_url?: string | null;
          is_published?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['gallery_albums']['Insert']>;
        Relationships: [];
      };
      gallery_media: {
        Row: {
          id: string;
          album_id: string;
          title: string | null;
          caption: string | null;
          image_url: string;
          alt_text: string | null;
          tags: string[];
          is_featured: boolean;
          sort_order: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          album_id: string;
          title?: string | null;
          caption?: string | null;
          image_url: string;
          alt_text?: string | null;
          tags?: string[];
          is_featured?: boolean;
          sort_order?: number;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['gallery_media']['Insert']>;
        Relationships: [];
      };
      career_openings: {
        Row: {
          id: string;
          slug: string;
          title: string;
          department: string | null;
          location: string | null;
          employment_type: string | null;
          summary: string | null;
          description: string | null;
          requirements: Json;
          deadline: string | null;
          is_published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          title: string;
          department?: string | null;
          location?: string | null;
          employment_type?: string | null;
          summary?: string | null;
          description?: string | null;
          requirements?: Json;
          deadline?: string | null;
          is_published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['career_openings']['Insert']>;
        Relationships: [];
      };
      career_applications: {
        Row: {
          id: string;
          career_id: string;
          full_name: string;
          email: string;
          phone: string | null;
          linkedin_url: string | null;
          portfolio_url: string | null;
          cover_letter: string | null;
          status: 'new' | 'reviewing' | 'shortlisted' | 'rejected' | 'hired';
          created_at: string;
        };
        Insert: {
          id?: string;
          career_id: string;
          full_name: string;
          email: string;
          phone?: string | null;
          linkedin_url?: string | null;
          portfolio_url?: string | null;
          cover_letter?: string | null;
          status?: 'new' | 'reviewing' | 'shortlisted' | 'rejected' | 'hired';
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['career_applications']['Insert']>;
        Relationships: [];
      };
      inquiries: {
        Row: {
          id: string;
          inquiry_type: InquiryType;
          full_name: string;
          email: string;
          phone: string | null;
          organization: string | null;
          subject: string | null;
          message: string;
          source_page: string | null;
          ad_campaign_id: string | null;
          status: InquiryStatus;
          assigned_to: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          inquiry_type?: InquiryType;
          full_name: string;
          email: string;
          phone?: string | null;
          organization?: string | null;
          subject?: string | null;
          message: string;
          source_page?: string | null;
          ad_campaign_id?: string | null;
          status?: InquiryStatus;
          assigned_to?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['inquiries']['Insert']>;
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          seq_id?: number;
          actor_id: string | null;
          actor_email: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          summary: string | null;
          category?: AuditLogCategory;
          severity?: AuditLogSeverity;
          ip_hash?: string | null;
          user_agent?: string | null;
          request_id?: string | null;
          prev_hash?: string | null;
          entry_hash?: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          seq_id?: number;
          actor_id?: string | null;
          actor_email?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          summary?: string | null;
          category?: AuditLogCategory;
          severity?: AuditLogSeverity;
          ip_hash?: string | null;
          user_agent?: string | null;
          request_id?: string | null;
          prev_hash?: string | null;
          entry_hash?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['audit_logs']['Insert']>;
        Relationships: [];
      };
      cookie_consents: {
        Row: {
          id: string;
          anonymous_id: string;
          categories: Json;
          policy_version: string;
          user_agent_hash: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          anonymous_id: string;
          categories?: Json;
          policy_version?: string;
          user_agent_hash?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['cookie_consents']['Insert']>;
        Relationships: [];
      };
      accessibility_feedback: {
        Row: {
          id: string;
          page_url: string;
          message: string;
          contact: string | null;
          assistive_tech: string | null;
          status: AccessibilityFeedbackStatus;
          resolution_notes: string | null;
          assigned_to: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          page_url: string;
          message: string;
          contact?: string | null;
          assistive_tech?: string | null;
          status?: AccessibilityFeedbackStatus;
          resolution_notes?: string | null;
          assigned_to?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['accessibility_feedback']['Insert']>;
        Relationships: [];
      };
      email_anti_abuse_settings: {
        Row: {
          id: number;
          outbound_email_enabled: boolean;
          disable_unverified_external_replies: boolean;
          require_captcha_public_forms: boolean;
          turnstile_site_key: string | null;
          rate_limit_max_submissions: number;
          rate_limit_window_minutes: number;
          min_form_fill_ms: number;
          daily_outbound_email_cap: number;
          internal_alert_recipients: string[];
          updated_at: string;
        };
        Insert: {
          id?: number;
          outbound_email_enabled?: boolean;
          disable_unverified_external_replies?: boolean;
          require_captcha_public_forms?: boolean;
          turnstile_site_key?: string | null;
          rate_limit_max_submissions?: number;
          rate_limit_window_minutes?: number;
          min_form_fill_ms?: number;
          daily_outbound_email_cap?: number;
          internal_alert_recipients?: string[];
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['email_anti_abuse_settings']['Insert']>;
        Relationships: [];
      };
      captcha_challenges: {
        Row: {
          id: string;
          token_hash: string;
          answer_hash: string;
          ip_hash: string;
          expires_at: string;
          used_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          token_hash: string;
          answer_hash: string;
          ip_hash: string;
          expires_at: string;
          used_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['captcha_challenges']['Insert']>;
        Relationships: [];
      };
      form_rate_limits: {
        Row: {
          id: string;
          ip_hash: string;
          form_type: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          ip_hash: string;
          form_type: string;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['form_rate_limits']['Insert']>;
        Relationships: [];
      };
      email_anti_abuse_logs: {
        Row: {
          id: string;
          event_type: string;
          form_type: string | null;
          ip_hash: string | null;
          recipient_domain: string | null;
          provider_key: string | null;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_type: string;
          form_type?: string | null;
          ip_hash?: string | null;
          recipient_domain?: string | null;
          provider_key?: string | null;
          details?: Json;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['email_anti_abuse_logs']['Insert']>;
        Relationships: [];
      };
      opt_out_logs: {
        Row: {
          id: string;
          channel: 'email' | 'sms' | 'both';
          action: 'opt_out' | 'opt_in';
          contact_id: string | null;
          identifier_hash: string;
          source: 'one_click_header' | 'signed_link' | 'self_service_form' | 'admin';
          created_at: string;
        };
        Insert: {
          id?: string;
          channel: 'email' | 'sms' | 'both';
          action: 'opt_out' | 'opt_in';
          contact_id?: string | null;
          identifier_hash: string;
          source: 'one_click_header' | 'signed_link' | 'self_service_form' | 'admin';
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['opt_out_logs']['Insert']>;
        Relationships: [];
      };
      notification_templates: {
        Row: {
          id: string;
          slug: string;
          name: string;
          channel: NotificationTemplateChannel;
          trigger_key: string;
          subject: string | null;
          preheader: string | null;
          body_html: string | null;
          body_text: string;
          merge_variables: Json;
          is_active: boolean;
          is_default: boolean;
          created_by: string | null;
          updated_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          slug: string;
          name: string;
          channel: NotificationTemplateChannel;
          trigger_key: string;
          subject?: string | null;
          preheader?: string | null;
          body_html?: string | null;
          body_text: string;
          merge_variables?: Json;
          is_active?: boolean;
          is_default?: boolean;
          created_by?: string | null;
          updated_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['notification_templates']['Insert']>;
        Relationships: [];
      };
      invoices: {
        Row: {
          id: string;
          invoice_number: string;
          registration_id: string | null;
          event_id: string | null;
          bill_to_name: string;
          bill_to_email: string | null;
          bill_to_phone: string | null;
          bill_to_organization: string | null;
          bill_to_address: string | null;
          bill_to_tin: string | null;
          currency: string;
          line_items: Json;
          subtotal: number;
          discount_total: number;
          tax_rate: number;
          tax_amount: number;
          tax_breakdown?: Json;
          total_amount: number;
          amount_paid: number;
          status: InvoiceStatus;
          payment_method: string | null;
          payment_reference: string | null;
          po_number?: string | null;
          po_document_url?: string | null;
          payment_terms?: PaymentTerms;
          po_approval_status?: PoApprovalStatus;
          po_reviewed_by?: string | null;
          po_reviewed_at?: string | null;
          po_review_notes?: string | null;
          due_date: string | null;
          issued_at: string;
          paid_at: string | null;
          notes: string | null;
          bank_details: Json;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          invoice_number?: string;
          registration_id?: string | null;
          event_id?: string | null;
          bill_to_name: string;
          bill_to_email?: string | null;
          bill_to_phone?: string | null;
          bill_to_organization?: string | null;
          bill_to_address?: string | null;
          bill_to_tin?: string | null;
          currency?: string;
          line_items?: Json;
          subtotal?: number;
          discount_total?: number;
          tax_rate?: number;
          tax_amount?: number;
          tax_breakdown?: Json;
          total_amount?: number;
          amount_paid?: number;
          status?: InvoiceStatus;
          payment_method?: string | null;
          payment_reference?: string | null;
          po_number?: string | null;
          po_document_url?: string | null;
          payment_terms?: PaymentTerms;
          po_approval_status?: PoApprovalStatus;
          po_reviewed_by?: string | null;
          po_reviewed_at?: string | null;
          po_review_notes?: string | null;
          due_date?: string | null;
          issued_at?: string;
          paid_at?: string | null;
          notes?: string | null;
          bank_details?: Json;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['invoices']['Insert']>;
        Relationships: [];
      };
      partners_sponsors: {
        Row: {
          id: string;
          name: string;
          slug: string;
          category: PartnerSponsorCategory;
          logo_url: string | null;
          website_url: string | null;
          media_channel: string | null;
          description: string | null;
          event_id: string | null;
          featured_on_home: boolean;
          show_on_event_badges?: boolean;
          show_on_certificates?: boolean;
          show_on_newsletters?: boolean;
          show_on_event_detail?: boolean;
          is_published: boolean;
          display_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          category?: PartnerSponsorCategory;
          logo_url?: string | null;
          website_url?: string | null;
          media_channel?: string | null;
          description?: string | null;
          event_id?: string | null;
          featured_on_home?: boolean;
          show_on_event_badges?: boolean;
          show_on_certificates?: boolean;
          show_on_newsletters?: boolean;
          show_on_event_detail?: boolean;
          is_published?: boolean;
          display_order?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['partners_sponsors']['Insert']>;
        Relationships: [];
      };
      system_backups: {
        Row: {
          id: string;
          label: string;
          backup_type: string;
          schema_version: string;
          table_counts: Json;
          total_rows: number;
          byte_size: number;
          sha256_hash: string;
          status: string;
          notes: string | null;
          restored_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          label: string;
          backup_type?: string;
          schema_version?: string;
          table_counts?: Json;
          total_rows?: number;
          byte_size?: number;
          sha256_hash: string;
          status?: string;
          notes?: string | null;
          restored_at?: string | null;
          created_by?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['system_backups']['Insert']>;
        Relationships: [];
      };
      analytics_events: {
        Row: {
          id: string;
          session_id: string;
          event_type: AnalyticsEventType;
          path: string;
          cta_id: string | null;
          cta_label: string | null;
          referrer_host: string | null;
          traffic_source: TrafficSource;
          utm_source: string | null;
          utm_medium: string | null;
          utm_campaign: string | null;
          device_type: string;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          session_id: string;
          event_type: AnalyticsEventType;
          path: string;
          cta_id?: string | null;
          cta_label?: string | null;
          referrer_host?: string | null;
          traffic_source?: TrafficSource;
          utm_source?: string | null;
          utm_medium?: string | null;
          utm_campaign?: string | null;
          device_type?: string;
          metadata?: Json;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['analytics_events']['Insert']>;
        Relationships: [];
      };
      web_vitals_metrics: {
        Row: {
          id: string;
          path: string;
          metric_name: WebVitalMetricName;
          metric_value: number;
          rating: WebVitalRating;
          device_type: string;
          navigation_type: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          path: string;
          metric_name: WebVitalMetricName;
          metric_value: number;
          rating: WebVitalRating;
          device_type?: string;
          navigation_type?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['web_vitals_metrics']['Insert']>;
        Relationships: [];
      };
      invoice_payments: {
        Row: {
          id: string;
          invoice_id: string;
          registration_id: string | null;
          amount: number;
          currency: string;
          payment_method: string;
          reference: string | null;
          received_at: string;
          recorded_by: string | null;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          invoice_id: string;
          registration_id?: string | null;
          amount: number;
          currency?: string;
          payment_method?: string;
          reference?: string | null;
          received_at?: string;
          recorded_by?: string | null;
          notes?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['invoice_payments']['Insert']>;
        Relationships: [];
      };
      credit_notes: {
        Row: {
          id: string;
          credit_note_number: string;
          invoice_id: string;
          registration_id: string | null;
          amount: number;
          currency: string;
          reason: string;
          policy_tier: CreditNotePolicyTier;
          refund_method: string;
          gateway_refund_ref: string | null;
          status: CreditNoteStatus;
          issued_by: string | null;
          issued_at: string;
          refunded_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          credit_note_number?: string;
          invoice_id: string;
          registration_id?: string | null;
          amount: number;
          currency?: string;
          reason: string;
          policy_tier?: CreditNotePolicyTier;
          refund_method?: string;
          gateway_refund_ref?: string | null;
          status?: CreditNoteStatus;
          issued_by?: string | null;
          issued_at?: string;
          refunded_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['credit_notes']['Insert']>;
        Relationships: [];
      };
      payment_challenges: {
        Row: {
          id: string;
          case_number: string;
          registration_id: string | null;
          invoice_id: string | null;
          event_id: string | null;
          challenge_type: PaymentChallengeType;
          reporter_name: string;
          reporter_email: string;
          reporter_phone: string | null;
          registration_code: string | null;
          payment_provider: string | null;
          transaction_reference: string | null;
          amount_claimed: number;
          currency: string;
          deducted_at: string | null;
          description: string;
          evidence_url: string | null;
          policy_acknowledged: boolean;
          status: PaymentChallengeStatus;
          priority: PaymentChallengePriority;
          resolution_notes: string | null;
          credit_note_id: string | null;
          assigned_to: string | null;
          resolved_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          case_number?: string;
          registration_id?: string | null;
          invoice_id?: string | null;
          event_id?: string | null;
          challenge_type: PaymentChallengeType;
          reporter_name: string;
          reporter_email: string;
          reporter_phone?: string | null;
          registration_code?: string | null;
          payment_provider?: string | null;
          transaction_reference?: string | null;
          amount_claimed?: number;
          currency?: string;
          deducted_at?: string | null;
          description: string;
          evidence_url?: string | null;
          policy_acknowledged?: boolean;
          status?: PaymentChallengeStatus;
          priority?: PaymentChallengePriority;
          resolution_notes?: string | null;
          credit_note_id?: string | null;
          assigned_to?: string | null;
          resolved_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_challenges']['Insert']>;
        Relationships: [];
      };
      payment_webhook_events: {
        Row: {
          id: string;
          provider: string;
          external_event_id: string | null;
          event_type: string;
          reference: string | null;
          signature_valid: boolean;
          status: PaymentWebhookEventStatus;
          payload: Json;
          error_message: string | null;
          processed_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          provider: string;
          external_event_id?: string | null;
          event_type: string;
          reference?: string | null;
          signature_valid?: boolean;
          status?: PaymentWebhookEventStatus;
          payload?: Json;
          error_message?: string | null;
          processed_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_webhook_events']['Insert']>;
        Relationships: [];
      };
      event_waitlist: {
        Row: {
          id: string;
          event_id: string;
          full_name: string;
          email: string;
          phone: string | null;
          organization: string | null;
          seats_requested: number;
          status: EventWaitlistStatus;
          promoted_at: string | null;
          expires_at: string | null;
          notes: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          full_name: string;
          email: string;
          phone?: string | null;
          organization?: string | null;
          seats_requested?: number;
          status?: EventWaitlistStatus;
          promoted_at?: string | null;
          expires_at?: string | null;
          notes?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['event_waitlist']['Insert']>;
        Relationships: [];
      };
      promo_codes: {
        Row: {
          id: string;
          code: string;
          description: string | null;
          discount_type: PromoCodeDiscountType;
          discount_value: number;
          event_id: string | null;
          partner_id: string | null;
          max_uses: number | null;
          uses_count: number;
          min_delegates: number;
          valid_from: string | null;
          valid_until: string | null;
          is_active: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          code: string;
          description?: string | null;
          discount_type?: PromoCodeDiscountType;
          discount_value: number;
          event_id?: string | null;
          partner_id?: string | null;
          max_uses?: number | null;
          uses_count?: number;
          min_delegates?: number;
          valid_from?: string | null;
          valid_until?: string | null;
          is_active?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['promo_codes']['Insert']>;
        Relationships: [];
      };
      event_feedback_surveys: {
        Row: {
          id: string;
          event_id: string;
          registration_id: string | null;
          attendee_id: string | null;
          respondent_name: string;
          respondent_email: string;
          nps_score: number;
          content_rating: number;
          facilitator_rating: number;
          logistics_rating: number;
          key_takeaways: string | null;
          improvement_suggestions: string | null;
          allow_testimonial_quote: boolean;
          submitted_at: string;
        };
        Insert: {
          id?: string;
          event_id: string;
          registration_id?: string | null;
          attendee_id?: string | null;
          respondent_name: string;
          respondent_email: string;
          nps_score: number;
          content_rating: number;
          facilitator_rating: number;
          logistics_rating: number;
          key_takeaways?: string | null;
          improvement_suggestions?: string | null;
          allow_testimonial_quote?: boolean;
          submitted_at?: string;
        };
        Update: Partial<Database['public']['Tables']['event_feedback_surveys']['Insert']>;
        Relationships: [];
      };
      team_members: {
        Row: {
          id: string;
          full_name: string;
          slug: string;
          role_title: string;
          department: string | null;
          bio: string | null;
          photo_url: string | null;
          email: string | null;
          linkedin_url: string | null;
          credentials: string | null;
          is_executive: boolean;
          is_faculty: boolean;
          is_signatory: boolean;
          display_order: number;
          is_published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          full_name: string;
          slug: string;
          role_title: string;
          department?: string | null;
          bio?: string | null;
          photo_url?: string | null;
          email?: string | null;
          linkedin_url?: string | null;
          credentials?: string | null;
          is_executive?: boolean;
          is_faculty?: boolean;
          is_signatory?: boolean;
          display_order?: number;
          is_published?: boolean;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['team_members']['Insert']>;
        Relationships: [];
      };
      scheduled_notification_runs: {
        Row: {
          id: string;
          job_key: string;
          job_type: string;
          entity_id: string | null;
          status: string;
          details: Json;
          executed_at: string;
        };
        Insert: {
          id?: string;
          job_key: string;
          job_type: string;
          entity_id?: string | null;
          status?: string;
          details?: Json;
          executed_at?: string;
        };
        Update: Partial<Database['public']['Tables']['scheduled_notification_runs']['Insert']>;
        Relationships: [];
      };
      newsletter_issues: {
        Row: {
          id: string;
          issue_number: string;
          slug: string;
          title: string;
          subtitle: string | null;
          edition_type: NewsletterEditionType;
          cover_image_url: string | null;
          summary: string | null;
          content_markdown: string;
          body_html: string | null;
          pdf_url: string | null;
          pdf_filename: string | null;
          sponsor_partner_id?: string | null;
          sponsor_snapshot?: Json | null;
          target_audience: NewsletterTargetAudience;
          target_tags: string[];
          status: NewsletterIssueStatus;
          scheduled_for: string | null;
          sent_at: string | null;
          published_publicly: boolean;
          recipient_count: number;
          sent_count: number;
          failed_count: number;
          send_cursor_index: number;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          issue_number?: string;
          slug: string;
          title: string;
          subtitle?: string | null;
          edition_type?: NewsletterEditionType;
          cover_image_url?: string | null;
          summary?: string | null;
          content_markdown?: string;
          body_html?: string | null;
          pdf_url?: string | null;
          pdf_filename?: string | null;
          sponsor_partner_id?: string | null;
          sponsor_snapshot?: Json | null;
          target_audience?: NewsletterTargetAudience;
          target_tags?: string[];
          status?: NewsletterIssueStatus;
          scheduled_for?: string | null;
          sent_at?: string | null;
          published_publicly?: boolean;
          recipient_count?: number;
          sent_count?: number;
          failed_count?: number;
          send_cursor_index?: number;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['newsletter_issues']['Insert']>;
        Relationships: [];
      };
      alumni_otp_sessions: {
        Row: {
          id: string;
          email: string;
          otp_hash: string;
          session_token_hash: string | null;
          attempts: number;
          otp_expires_at: string;
          session_expires_at: string | null;
          verified_at: string | null;
          revoked_at: string | null;
          ip_hash: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          otp_hash: string;
          session_token_hash?: string | null;
          attempts?: number;
          otp_expires_at: string;
          session_expires_at?: string | null;
          verified_at?: string | null;
          revoked_at?: string | null;
          ip_hash?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['alumni_otp_sessions']['Insert']>;
        Relationships: [];
      };
      course_materials: {
        Row: {
          id: string;
          program_id: string | null;
          event_id: string | null;
          title: string;
          description: string | null;
          material_type: CourseMaterialType;
          storage_bucket: string;
          storage_path: string | null;
          external_url: string | null;
          file_name: string | null;
          file_size_bytes: number | null;
          mime_type: string | null;
          sort_order: number;
          is_published: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          program_id?: string | null;
          event_id?: string | null;
          title: string;
          description?: string | null;
          material_type?: CourseMaterialType;
          storage_bucket?: string;
          storage_path?: string | null;
          external_url?: string | null;
          file_name?: string | null;
          file_size_bytes?: number | null;
          mime_type?: string | null;
          sort_order?: number;
          is_published?: boolean;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['course_materials']['Insert']>;
        Relationships: [];
      };
      payment_sms_security_settings: {
        Row: {
          id: number;
          payments_kill_switch: boolean;
          enforce_key_mode_parity: boolean;
          require_webhook_secret_for_live: boolean;
          paystack_verify_source_ip: boolean;
          paystack_double_verify_webhook: boolean;
          max_initiations_per_ip_15m: number;
          max_initiations_per_registration_hour: number;
          max_verify_attempts_per_ip_15m: number;
          high_value_alert_threshold_ghs: number;
          high_value_alert_threshold_usd: number;
          blocked_ip_hashes: string[];
          blocked_email_domains: string[];
          outbound_sms_enabled: boolean;
          daily_outbound_sms_cap: number;
          sms_max_per_recipient_hour: number;
          sms_allowed_country_prefixes: string[];
          sms_block_unpaid_external: boolean;
          sms_max_segments_per_message: number;
          turnstile_enforcement_mode: TurnstileEnforcementMode;
          updated_at: string;
        };
        Insert: {
          id?: number;
          payments_kill_switch?: boolean;
          enforce_key_mode_parity?: boolean;
          require_webhook_secret_for_live?: boolean;
          paystack_verify_source_ip?: boolean;
          paystack_double_verify_webhook?: boolean;
          max_initiations_per_ip_15m?: number;
          max_initiations_per_registration_hour?: number;
          max_verify_attempts_per_ip_15m?: number;
          high_value_alert_threshold_ghs?: number;
          high_value_alert_threshold_usd?: number;
          blocked_ip_hashes?: string[];
          blocked_email_domains?: string[];
          outbound_sms_enabled?: boolean;
          daily_outbound_sms_cap?: number;
          sms_max_per_recipient_hour?: number;
          sms_allowed_country_prefixes?: string[];
          sms_block_unpaid_external?: boolean;
          sms_max_segments_per_message?: number;
          turnstile_enforcement_mode?: TurnstileEnforcementMode;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_sms_security_settings']['Insert']>;
        Relationships: [];
      };
      sms_dispatch_logs: {
        Row: {
          id: string;
          provider_key: string;
          recipient_phone_masked: string;
          recipient_phone_hash: string;
          country_prefix: string | null;
          context: string;
          status: SmsDispatchStatus;
          block_code: string | null;
          segments: number;
          encoding: string;
          provider_message_id: string | null;
          error_message: string | null;
          actor_id: string | null;
          actor_email: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          provider_key: string;
          recipient_phone_masked: string;
          recipient_phone_hash: string;
          country_prefix?: string | null;
          context?: string;
          status: SmsDispatchStatus;
          block_code?: string | null;
          segments?: number;
          encoding?: string;
          provider_message_id?: string | null;
          error_message?: string | null;
          actor_id?: string | null;
          actor_email?: string | null;
          metadata?: Json;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['sms_dispatch_logs']['Insert']>;
        Relationships: [];
      };
      payment_fraud_events: {
        Row: {
          id: string;
          event_type: string;
          severity: AuditLogSeverity;
          provider_key: string | null;
          reference: string | null;
          registration_id: string | null;
          ip_hash: string | null;
          risk_score: number;
          details: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          event_type: string;
          severity?: AuditLogSeverity;
          provider_key?: string | null;
          reference?: string | null;
          registration_id?: string | null;
          ip_hash?: string | null;
          risk_score?: number;
          details?: Json;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_fraud_events']['Insert']>;
        Relationships: [];
      };
      registration_qr_links: {
        Row: {
          id: string;
          short_code: string;
          target_type: QrLinkTargetType;
          event_id: string | null;
          program_id: string | null;
          label: string;
          auto_expire_with_event: boolean;
          expires_at: string | null;
          is_revoked: boolean;
          revoked_at: string | null;
          scan_count: number;
          last_scanned_at: string | null;
          utm_source: string;
          utm_medium: string;
          utm_campaign: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          short_code: string;
          target_type: QrLinkTargetType;
          event_id?: string | null;
          program_id?: string | null;
          label?: string;
          auto_expire_with_event?: boolean;
          expires_at?: string | null;
          is_revoked?: boolean;
          revoked_at?: string | null;
          scan_count?: number;
          last_scanned_at?: string | null;
          utm_source?: string;
          utm_medium?: string;
          utm_campaign?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['registration_qr_links']['Insert']>;
        Relationships: [];
      };
      payment_receipts: {
        Row: {
          id: string;
          receipt_number: string;
          invoice_id: string | null;
          registration_id: string | null;
          event_id: string | null;
          invoice_payment_id: string | null;
          receipt_source: PaymentReceiptSource;
          payer_name: string;
          payer_email: string | null;
          payer_phone: string | null;
          payer_organization: string | null;
          payer_tin: string | null;
          currency: string;
          amount_paid: number;
          tax_amount: number;
          tax_breakdown: Json;
          line_items: Json;
          payment_method: string;
          gateway_provider: string | null;
          gateway_reference: string | null;
          payment_date: string;
          issued_at: string;
          issued_by: string | null;
          issued_by_name: string | null;
          support_reason: string | null;
          reprint_count: number;
          last_downloaded_at: string | null;
          status: PaymentReceiptStatus;
          void_reason: string | null;
          voided_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          receipt_number?: string;
          invoice_id?: string | null;
          registration_id?: string | null;
          event_id?: string | null;
          invoice_payment_id?: string | null;
          receipt_source?: PaymentReceiptSource;
          payer_name: string;
          payer_email?: string | null;
          payer_phone?: string | null;
          payer_organization?: string | null;
          payer_tin?: string | null;
          currency?: string;
          amount_paid?: number;
          tax_amount?: number;
          tax_breakdown?: Json;
          line_items?: Json;
          payment_method?: string;
          gateway_provider?: string | null;
          gateway_reference?: string | null;
          payment_date?: string;
          issued_at?: string;
          issued_by?: string | null;
          issued_by_name?: string | null;
          support_reason?: string | null;
          reprint_count?: number;
          last_downloaded_at?: string | null;
          status?: PaymentReceiptStatus;
          void_reason?: string | null;
          voided_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: Partial<Database['public']['Tables']['payment_receipts']['Insert']>;
        Relationships: [];
      };
      admin_notifications: {
        Row: {
          id: string;
          category: AdminNotificationCategory;
          severity: AdminNotificationSeverity;
          title: string;
          body: string;
          target_route: string;
          entity_type: string | null;
          entity_id: string | null;
          metadata: Json;
          is_read: boolean;
          read_by: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          category: AdminNotificationCategory;
          severity?: AdminNotificationSeverity;
          title: string;
          body: string;
          target_route?: string;
          entity_type?: string | null;
          entity_id?: string | null;
          metadata?: Json;
          is_read?: boolean;
          read_by?: string | null;
          read_at?: string | null;
          created_at?: string;
        };
        Update: Partial<Database['public']['Tables']['admin_notifications']['Insert']>;
        Relationships: [];
      };
    };
    Views: {
      public_payment_providers: {
        Row: {
          id: string;
          provider_key: PaymentProviderKey;
          display_name: string;
          description: string | null;
          supported_currencies: Json;
          supported_methods: Json;
          is_active: boolean;
          is_default: boolean;
          mode: 'sandbox' | 'live';
          public_config: Json;
          updated_at: string;
        };
        Relationships: [];
      };
      admin_payment_providers: {
        Row: {
          id: string;
          provider_key: PaymentProviderKey;
          display_name: string;
          description: string | null;
          supported_currencies: Json;
          supported_methods: Json;
          is_active: boolean;
          is_default: boolean;
          mode: 'sandbox' | 'live';
          public_config: Json;
          last_tested_at: string | null;
          last_test_status: string | null;
          last_test_message: string | null;
          updated_at: string;
        };
        Relationships: [];
      };
      admin_notification_providers: {
        Row: {
          id: string;
          channel: 'email' | 'sms';
          provider_key: string;
          display_name: string;
          description: string | null;
          is_active: boolean;
          is_default: boolean;
          public_config: Json;
          sender_name: string | null;
          sender_address_or_id: string | null;
          last_tested_at: string | null;
          last_test_status: string | null;
          last_test_message: string | null;
          updated_at: string;
        };
        Relationships: [];
      };
    };
    Functions: {
      search_tsl_content: {
        Args: {
          query_text: string;
          max_results?: number;
        };
        Returns: {
          entity_type: string;
          id: string;
          slug: string;
          title: string;
          subtitle: string | null;
          summary: string | null;
          category: string | null;
          url_path: string;
          cover_image_url: string | null;
          published_or_start_at: string | null;
          score: number;
        }[];
      };
      verify_certificate: {
        Args: {
          cert_code: string;
        };
        Returns: {
          certificate_code: string;
          status: string;
          is_valid: boolean;
          recipient_name: string;
          organization: string | null;
          program_title: string;
          completion_date: string | null;
          issue_date: string;
          event_title: string | null;
          event_slug: string | null;
          program_slug: string | null;
          rendered_metadata: Json;
        }[];
      };
      track_ad_event: {
        Args: {
          p_ad_id: string;
          p_event_type: string;
        };
        Returns: boolean;
      };
      subscribe_newsletter: {
        Args: {
          p_email: string;
          p_full_name?: string;
          p_organization?: string | null;
          p_phone?: string | null;
        };
        Returns: Json;
      };
      create_event_registration: {
        Args: {
          p_event_id: string;
          p_booking_type: string;
          p_primary_contact_name: string;
          p_primary_contact_email: string;
          p_primary_contact_phone: string;
          p_organization?: string | null;
          p_job_title?: string | null;
          p_attendance_mode?: string;
          p_marketing_opt_in?: boolean;
          p_sms_opt_in?: boolean;
          p_notes?: string | null;
          p_attendees?: Json;
        };
        Returns: Json;
      };
      admin_get_provider_secret_status: {
        Args: Record<string, never>;
        Returns: {
          provider_group: string;
          provider_key: string;
          configured_keys: string[];
        }[];
      };
      log_auth_event: {
        Args: {
          p_action: string;
          p_summary?: string | null;
          p_metadata?: Json;
        };
        Returns: boolean;
      };
      check_media_references: {
        Args: {
          p_urls: string[];
        };
        Returns: {
          url: string;
          entity_type: string;
          entity_id: string;
          entity_label: string;
          page_or_location: string;
          field_name: string;
          admin_route: string;
        }[];
      };
      admin_set_role_permissions: {
        Args: {
          p_role: string;
          p_permissions: string[];
        };
        Returns: Json;
      };
      generate_invoice_number: {
        Args: Record<string, never>;
        Returns: string;
      };
      generate_credit_note_number: {
        Args: Record<string, never>;
        Returns: string;
      };
      generate_payment_challenge_number: {
        Args: Record<string, never>;
        Returns: string;
      };
      generate_payment_receipt_number: {
        Args: Record<string, never>;
        Returns: string;
      };
      generate_newsletter_issue_number: {
        Args: Record<string, never>;
        Returns: string;
      };
      admin_get_db_storage_metrics: {
        Args: Record<string, never>;
        Returns: Json;
      };
      admin_find_orphaned_storage_objects: {
        Args: Record<string, never>;
        Returns: {
          name: string;
          bucket_id: string;
          size_bytes: number;
          mime_type: string;
          created_at: string;
          public_url: string;
        }[];
      };
      verify_audit_log_chain: {
        Args: {
          p_limit?: number;
        };
        Returns: Json;
      };
      increment_qr_link_scan: {
        Args: {
          p_link_id: string;
        };
        Returns: undefined;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
}

export type PublicTableName = keyof Database['public']['Tables'];
export type TableRow<T extends PublicTableName> = Database['public']['Tables'][T]['Row'];
export type TableInsert<T extends PublicTableName> = Database['public']['Tables'][T]['Insert'];
export type TableUpdate<T extends PublicTableName> = Database['public']['Tables'][T]['Update'];
