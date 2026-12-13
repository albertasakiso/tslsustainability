import { createContext, useContext, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AdminActor } from './adminUtils';

export type AdminDensity = 'comfortable' | 'compact';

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
