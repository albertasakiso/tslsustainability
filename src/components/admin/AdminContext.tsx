import { createContext, useContext, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { isSupabaseConfigured, subscribeToTableChanges } from '../../lib/supabase';
import type {
  AdminNotificationCategory,
  AdminNotificationSeverity,
  PublicTableName,
} from '../../lib/database.types';
import type { AdminActor } from './adminUtils';

export type { AdminNotificationCategory, AdminNotificationSeverity };

export type AdminDensity = 'comfortable' | 'compact';

export interface AdminNotificationItem {
  id: string;
  category: AdminNotificationCategory;
  severity: AdminNotificationSeverity;
  title: string;
  body: string;
  target_route: string;
  entity_type: string | null;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  is_read: boolean;
  read_by: string | null;
  read_at: string | null;
  created_at: string;
}

export interface AdminPileCounts {
  pendingRegistrations: number;
  openChallenges: number;
  pendingInquiries: number;
  pendingCareers: number;
  openAccessibility: number;
  pendingBadgePrints: number;
  pendingWaitlist: number;
  unreadNotifications: number;
}

export const INITIAL_ADMIN_PILE_COUNTS: AdminPileCounts = {
  pendingRegistrations: 0,
  openChallenges: 0,
  pendingInquiries: 0,
  pendingCareers: 0,
  openAccessibility: 0,
  pendingBadgePrints: 0,
  pendingWaitlist: 0,
  unreadNotifications: 0,
};

export interface AdminContextValue {
  actor: AdminActor;
  permissions: string[];
  hasPermission: (key: string) => boolean;
  isSuperAdmin: boolean;
  density: AdminDensity;
  setDensity: (density: AdminDensity) => void;
  notify: (tone: 'success' | 'error' | 'info', text: string) => void;
  refreshMaintenance: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  pileCounts: AdminPileCounts;
  realtimeLive: boolean;
  refreshAdminCounts: () => Promise<void>;
}

export const AdminContext = createContext<AdminContextValue | null>(null);

/**
 * Tracks whether a keep-alive Admin module panel is currently the active route.
 * Defaults to `true` so standalone or non-cached views behave normally.
 */
export const AdminModuleActiveContext = createContext<boolean>(true);

export function useAdminModuleActive(): boolean {
  return useContext(AdminModuleActiveContext);
}

/**
 * Route-isolated wrapper around React Router's `useSearchParams` for keep-alive
 * Admin modules. While a module is hidden in the background, it retains the last
 * URLSearchParams from when it was active so another module's `?tab=...` query
 * string never unmounts its sub-tabs or discards unsaved form inputs.
 */
export function useAdminSearchParams() {
  const isActive = useAdminModuleActive();
  const [liveParams, setLiveParams] = useSearchParams();
  const frozenParamsRef = useRef<URLSearchParams>(liveParams);
  if (isActive) {
    frozenParamsRef.current = liveParams;
  }
  return [isActive ? liveParams : frozenParamsRef.current, setLiveParams] as const;
}

export function useAdminRealtimeSync(
  channelName: string,
  tables: readonly PublicTableName[],
  onRefresh: () => void | Promise<void>,
  options?: { debounceMs?: number; enabled?: boolean }
): void {
  const isModuleActive = useAdminModuleActive();
  const isActiveRef = useRef(isModuleActive);
  isActiveRef.current = isModuleActive;

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const pendingWhileHiddenRef = useRef(false);
  const debounceMs = options?.debounceMs ?? 400;
  const enabled = options?.enabled ?? true;
  const tablesKey = tables.join(',');

  useEffect(() => {
    if (isModuleActive && pendingWhileHiddenRef.current && enabled) {
      pendingWhileHiddenRef.current = false;
      void onRefreshRef.current();
    }
  }, [isModuleActive, enabled]);

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || !tablesKey) return;

    const tableList = tablesKey.split(',').filter(Boolean) as PublicTableName[];
    if (tableList.length === 0) return;

    let mounted = true;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerDebouncedRefresh = () => {
      if (!mounted) return;
      if (!isActiveRef.current) {
        pendingWhileHiddenRef.current = true;
        return;
      }
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        if (mounted && isActiveRef.current) {
          void onRefreshRef.current();
        }
      }, debounceMs);
    };

    const unsubscribe = subscribeToTableChanges(channelName, tableList, () => {
      triggerDebouncedRefresh();
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerDebouncedRefresh();
      }
    };

    const handleOnline = () => {
      triggerDebouncedRefresh();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);

    return () => {
      mounted = false;
      if (debounceTimer !== null) {
        clearTimeout(debounceTimer);
      }
      unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [channelName, tablesKey, debounceMs, enabled]);
}

export function useAdmin(): AdminContextValue {
  const ctx = useContext(AdminContext);
  if (!ctx) {
    throw new Error('useAdmin must be used within AdminRouter.');
  }
  return ctx;
}

export function useAdminOptional(): AdminContextValue | null {
  return useContext(AdminContext);
}
