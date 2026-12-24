'use server';
import { revalidatePath } from 'next/cache';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { addonEnabled } from '@/lib/server/addons';
import { privilegedClient } from '@/lib/server/supabase-auth';

export type ExpiryActionState = { error: string; success: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}
export async function saveExpiryRecord(_state: ExpiryActionState, form: FormData): Promise<ExpiryActionState> {
  const { activeCompanyId: companyId } = await requireAdminAccess();
  const fail = (error: string) => ({ error, success: '' });
  if (!companyId || !await addonEnabled(companyId, 'notification_engine')) return fail('Notification and Alert Engine is locked or unavailable.');
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const id = text('id'), name = text('name'), category = text('category'), holder = text('holder');
  const issue = text('issue_date'), expiry = text('expiry_date'), location = text('location_id'), recipients = text('recipients');
  const leadText = text('alert_days');
  if ((id && !uuid.test(id)) || !name || name.length > 160 || !category || category.length > 80 || holder.length > 160 || recipients.length > 500) return fail('Please check the record details.');
  if (!validDate(expiry) || (issue && (!validDate(issue) || issue > expiry))) return fail('Enter a valid expiry date and an issue date on or before expiry.');
  const parts = leadText.split(',').map(s => s.trim());
  if (parts.length > 10 || parts.some(s => !/^\d{1,4}$/.test(s) || Number(s) > 3650)) return fail('Enter up to 10 alert days between 0 and 3650, separated by commas.');
  if (location && !uuid.test(location)) return fail('Invalid location.');
  const payload = { company_id: companyId, name, category, holder, location_id: location || null, issue_date: issue || null, expiry_date: expiry, alert_enabled: form.get('alert_enabled') === 'on', alert_days: [...new Set(parts.map(Number))].sort((a,b) => b-a), recipients, email_enabled: form.get('email_enabled') === 'on', whatsapp_enabled: form.get('whatsapp_enabled') === 'on', updated_at: new Date().toISOString() };
  try {
    const db = privilegedClient();
    if (location) {
      const { data, error } = await db.from('locations').select('id').eq('company_id', companyId).eq('id', location).eq('active', true).maybeSingle();
      if (error || !data) return fail('Select an active location in your company.');
    }
    const result = id ? await db.from('expiry_records').update(payload).eq('company_id', companyId).eq('id', id).select('id').maybeSingle() : await db.from('expiry_records').insert(payload).select('id').maybeSingle();
    if (result.error || !result.data) return fail('Could not save the record. Check that the database migration is applied.');
  } catch { return fail('Service unavailable. Please try again.'); }
  revalidatePath('/company-admin/global-expiry-alerts');
  return { error: '', success: id ? 'Record updated.' : 'Record added.' };
}
export async function deleteExpiryRecord(_state: ExpiryActionState, form: FormData): Promise<ExpiryActionState> {
  const { activeCompanyId: companyId } = await requireAdminAccess();
  const id = String(form.get('id') ?? '');
  if (!companyId || !await addonEnabled(companyId, 'notification_engine')) return { error: 'Notification and Alert Engine is locked or unavailable.', success: '' };
  if (!uuid.test(id)) return { error: 'Invalid record.', success: '' };
  try {
    const { data, error } = await privilegedClient().from('expiry_records').delete().eq('company_id', companyId).eq('id', id).select('id').maybeSingle();
    if (error || !data) return { error: 'Could not delete the record.', success: '' };
  } catch { return { error: 'Service unavailable.', success: '' }; }
  revalidatePath('/company-admin/global-expiry-alerts');
  return { error: '', success: 'Record deleted.' };
}
