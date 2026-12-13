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
          address: string | null;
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
          address?: string | null;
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
          description: string | null;
          orientation: 'landscape' | 'portrait';
          primary_color: string | null;
          secondary_color: string | null;
          accent_color: string | null;
          border_style: string | null;
          background_pattern: string | null;
          logo_url: string | null;
          partner_logo_url: string | null;
          title_text: string | null;
          subtitle_text: string | null;
          body_template: string | null;
          signatories: Json;
          show_qr_verification: boolean;
          layout_config: Json;
          is_default: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          program_type?: string | null;
          description?: string | null;
          orientation?: 'landscape' | 'portrait';
          primary_color?: string | null;
          secondary_color?: string | null;
          accent_color?: string | null;
          border_style?: string | null;
          background_pattern?: string | null;
          logo_url?: string | null;
          partner_logo_url?: string | null;
          title_text?: string | null;
          subtitle_text?: string | null;
          body_template?: string | null;
          signatories?: Json;
          show_qr_verification?: boolean;
          layout_config?: Json;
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
          total_amount: number | null;
          currency: string;
          payment_status: PaymentStatus;
          payment_provider: string | null;
          payment_reference: string | null;
          invoice_number: string | null;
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
          total_amount?: number | null;
          currency?: string;
          payment_status?: PaymentStatus;
          payment_provider?: string | null;
          payment_reference?: string | null;
          invoice_number?: string | null;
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
          method: 'qr_scan' | 'manual';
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
          method?: 'qr_scan' | 'manual';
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
          status: 'valid' | 'revoked';
          rendered_metadata: Json;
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
          status?: 'valid' | 'revoked';
          rendered_metadata?: Json;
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
          actor_id: string | null;
          actor_email: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          summary: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_id?: string | null;
          actor_email?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          summary?: string | null;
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
