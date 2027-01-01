'use client';

import { createContext, useContext, useMemo } from 'react';
import type { PublicCompanyProfile, PublicPortal } from '@/lib/public-portal';
import type { PublicContent } from '@/lib/public-content';
import { buildPortalView, sitesWithRules, type PortalView } from '@/lib/portal-view';
import { MASTER_DIRECTORY, type EmployeeDirectory } from '@/lib/employee-directory';
import { createPortalDirectory } from '@/lib/portal-client';
import type { DirectoryUnavailableReason, Site } from '@/lib/types';

export type DirectoryMode = 'supabase' | 'sheet' | 'unavailable';
export type SafexBootstrap = {
  ready: boolean; tenantId: string | null; companySlug: string | null; sites: Site[]; companyName: string | null; companyProfile: PublicCompanyProfile | null; directory: EmployeeDirectory;
  directoryMode: DirectoryMode; employeeCount: number; degraded: boolean;
  directoryReason: DirectoryUnavailableReason | null;
  /**
   * The company's published content. null means it is not connected (no company resolved, or
   * the content could not be read); empty lists mean connected with nothing published.
   */
  view: PortalView | null;
};

// UI-only state: with no company in the URL there is no tenant, no sites and no content.
const PREVIEW: SafexBootstrap = {
  ready: true, tenantId: null, companySlug: null, sites: [],
  companyName: null, companyProfile: null, directory: MASTER_DIRECTORY, directoryMode: 'unavailable',
  employeeCount: 0, degraded: false, directoryReason: null, view: null
};
/** Set once per portal page, for the company resolved from the URL on the server. */
export type PortalContextValue = { portal: PublicPortal; content: PublicContent | null };
export const PortalContext = createContext<PortalContextValue | null>(null);
export function useSafexBootstrap(): SafexBootstrap {
  const value = useContext(PortalContext);
  return useMemo(() => {
    if (!value) return PREVIEW;
    const { portal, content } = value;
    return {
      ...PREVIEW, tenantId: portal.companyId, companySlug: portal.companySlug, companyName: portal.companyName,
      companyProfile: portal.profile, sites: sitesWithRules(portal.sites, content),
      view: content ? buildPortalView(content) : null,
      // The company's own employee lookup; the server scopes every search to this company.
      directory: createPortalDirectory(portal.companySlug), directoryMode: 'supabase'
    };
  }, [value]);
}
