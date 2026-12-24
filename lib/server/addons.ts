import 'server-only';
import { privilegedClient } from './supabase-auth';

export type AddonFeature = 'notification_engine' | 'salary_management';
export type AddonAccess = { notification_engine: boolean; salary_management: boolean };
export const LOCKED_ADDONS: AddonAccess = { notification_engine: false, salary_management: false };

/** Missing configuration, missing migration, expired subscription or any error is locked. */
export async function addonEnabled(companyId: string | null, feature: AddonFeature): Promise<boolean> {
  if (!companyId) return false;
  try {
    const { data, error } = await privilegedClient().rpc('company_addon_enabled', { p_company_id: companyId, p_feature: feature });
    return !error && data === true;
  } catch { return false; }
}
export async function loadAddonAccess(companyId: string | null): Promise<AddonAccess> {
  const [notification_engine, salary_management] = await Promise.all([
    addonEnabled(companyId, 'notification_engine'), addonEnabled(companyId, 'salary_management')
  ]);
  return { notification_engine, salary_management };
}
