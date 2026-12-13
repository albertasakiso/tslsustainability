import { createContext, useContext } from 'react';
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
