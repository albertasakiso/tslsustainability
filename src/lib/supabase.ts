import {
  createClient,
  type RealtimeChannel,
  type RealtimePostgresChangesPayload,
  type SupabaseClient,
} from '@supabase/supabase-js';
import type { Database, PublicTableName } from './database.types';

/**
 * Browser Supabase client — uses ONLY the public publishable key.
 * NEVER import or expose SUPABASE_SECRET_KEY / service_role key in client bundles.
 */
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabasePublishableKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

if (supabasePublishableKey.startsWith('sb_secret_')) {
  throw new Error(
    'Security violation: SUPABASE_SECRET_KEY must never be passed to VITE_SUPABASE_PUBLISHABLE_KEY.'
  );
}

export const isSupabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);

export const supabase: SupabaseClient<Database> = createClient<Database>(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabasePublishableKey || 'sb_publishable_placeholder',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  }
);

/**
 * Tables published via `supabase_realtime` for zero-refresh live CMS updates.
 */
export const REALTIME_CMS_TABLES = [
  'site_settings',
  'cms_sections',
  'ad_campaigns',
  'events',
  'academy_programs',
  'services',
  'news_articles',
  'gallery_albums',
  'gallery_media',
  'career_openings',
  'partners_sponsors',
  'team_members',
  'newsletter_issues',
  'course_materials',
] as const satisfies readonly PublicTableName[];

export type RealtimeCmsTable = (typeof REALTIME_CMS_TABLES)[number];

export interface DebouncedRealtimeOptions {
  debounceMs?: number;
  onStatusChange?: (status: string) => void;
}

/**
 * Subscribe to live PostgreSQL changes across one or more public tables.
 * Returns a cleanup callback suitable for React `useEffect`.
 */
export function subscribeToTableChanges(
  channelName: string,
  tables: readonly PublicTableName[],
  onChange: (payload: RealtimePostgresChangesPayload<Record<string, unknown>>) => void
): () => void {
  if (!isSupabaseConfigured || tables.length === 0) {
    return () => {};
  }

  let channel: RealtimeChannel = supabase.channel(channelName);

  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      (payload) => onChange(payload as RealtimePostgresChangesPayload<Record<string, unknown>>)
    );
  }

  channel.subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Debounced multi-table Supabase Realtime subscription that batches rapid bursts
 * of database changes into a single callback while exposing channel connection status.
 */
export function subscribeToTableChangesDebounced(
  channelName: string,
  tables: readonly PublicTableName[],
  onChange: (
    latestPayload: RealtimePostgresChangesPayload<Record<string, unknown>>,
    batchedTables: Set<string>
  ) => void,
  options: DebouncedRealtimeOptions = {}
): () => void {
  if (!isSupabaseConfigured || tables.length === 0) {
    return () => {};
  }

  const debounceMs = Math.max(50, options.debounceMs ?? 380);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pendingTables = new Set<string>();
  let latestPayload: RealtimePostgresChangesPayload<Record<string, unknown>> | null = null;
  let disposed = false;

  let channel: RealtimeChannel = supabase.channel(channelName);

  for (const table of tables) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      (payload) => {
        if (disposed) return;
        const typed = payload as RealtimePostgresChangesPayload<Record<string, unknown>>;
        latestPayload = typed;
        if (typed.table) pendingTables.add(typed.table);
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          if (disposed || !latestPayload) return;
          const tablesSnapshot = new Set(pendingTables);
          const payloadSnapshot = latestPayload;
          pendingTables = new Set<string>();
          onChange(payloadSnapshot, tablesSnapshot);
        }, debounceMs);
      }
    );
  }

  channel.subscribe((status) => {
    if (!disposed) {
      options.onStatusChange?.(status);
    }
  });

  return () => {
    disposed = true;
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    pendingTables.clear();
    void supabase.removeChannel(channel);
  };
}
