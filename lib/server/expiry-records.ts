import 'server-only';
import { privilegedClient } from './supabase-auth';
import type { ExpiryRecord } from '@/lib/expiry-tracker';

export async function loadExpiryRecords(companyId: string | null, locationId: string | null): Promise<ExpiryRecord[] | null> {
  if (!companyId) return null;
  try {
    let query = privilegedClient().from('expiry_records').select('id,name,category,holder,location_id,issue_date,expiry_date,alert_enabled,alert_days,recipients,email_enabled,whatsapp_enabled').eq('company_id', companyId).order('expiry_date');
    if (locationId) query = query.eq('location_id', locationId);
    const { data, error } = await query;
    return error ? null : data as ExpiryRecord[];
  } catch { return null; }
}
