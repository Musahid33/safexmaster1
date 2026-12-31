'use server';
import { revalidatePath } from 'next/cache';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { privilegedClient } from '@/lib/server/supabase-auth';

export type ActionState = { error: string; success: string };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ok = (success: string): ActionState => ({ error: '', success });
const fail = (error: string): ActionState => ({ error, success: '' });

async function guarded() {
  const context = await requireAdminAccess();
  if (!context.activeCompanyId) return null;
  try { return { db: privilegedClient(), companyId: context.activeCompanyId }; } catch { return null; }
}

const text = (form: FormData, key: string, max = 300) => String(form.get(key) ?? '').trim().slice(0, max);
const uuidOrNull = (value: string) => UUID_RE.test(value) ? value : null;

export async function setReportStatus(form: FormData): Promise<void> {
  const ctx = await guarded();
  const id = String(form.get('id') ?? '');
  const status = String(form.get('status') ?? '');
  if (!ctx || !UUID_RE.test(id) || !['open', 'in_progress', 'closed'].includes(status)) return;
  try { await ctx.db.from('reports').update({ status }).eq('company_id', ctx.companyId).eq('id', id); } catch { /* unavailable */ }
  revalidatePath('/company-admin');
}

const TRAINING_FORMATS = ['ppt', 'pdf', 'doc', 'image', 'html'];

/**
 * Training material is company-wide (no location): a video link or a module link with its
 * format. The link must be https so the worker portal can preview it safely.
 */
export async function addTraining(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const title = text(form, 'title', 200);
  const kind = form.get('kind') === 'video' ? 'video' : 'module';
  const format = kind === 'module' ? text(form, 'format', 10) : '';
  const description = text(form, 'description', 1000) || null;
  const publish = form.get('publish') === 'on';
  if (title.length < 3) return fail('Enter a training name.');
  if (kind === 'module' && !TRAINING_FORMATS.includes(format)) return fail('Choose the module format: PPT, PDF, DOC, image or HTML.');
  const rawUrl = text(form, 'resource_url', 2000);
  let resourceUrl: string | null = null;
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return fail('The link must start with https://');
      resourceUrl = parsed.href;
    } catch { return fail('Enter a valid https:// link.'); }
  }
  if (publish && !resourceUrl) return fail('Add the training link before publishing.');
  try {
    const { error } = await ctx.db.from('training').insert({
      company_id: ctx.companyId, title, kind, format: format || null, resource_url: resourceUrl,
      description, content_type: kind === 'video' ? 'Video' : 'Module', location_id: null,
      status: publish ? 'published' : 'draft'
    });
    if (error) return fail('Could not create the training. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/training');
  revalidatePath('/company-admin/training-videos');
  revalidatePath('/company-admin/training-modules');
  return ok(`Training "${title}" ${publish ? 'published' : 'saved as draft'}.`);
}

/** One employee's completed/pending training, saved from "View Training Records". */
export async function addTrainingRecord(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const userId = text(form, 'user_id', 40);
  const trainingId = uuidOrNull(text(form, 'training_id'));
  let title = text(form, 'title', 200);
  const hoursRaw = text(form, 'hours', 10);
  const venue = text(form, 'venue', 200) || null;
  const trainer = text(form, 'trainer', 200) || null;
  const heldOn = text(form, 'held_on', 10);
  const status = form.get('status') === 'pending' ? 'pending' : 'completed';
  if (!UUID_RE.test(userId)) return fail('Choose the employee.');
  const hours = Number(hoursRaw);
  if (!hoursRaw || !Number.isFinite(hours) || hours < 0 || hours > 1000) return fail('Enter hours between 0 and 1000.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(heldOn) || Number.isNaN(Date.parse(`${heldOn}T00:00:00Z`)) || new Date(`${heldOn}T00:00:00Z`).toISOString().slice(0, 10) !== heldOn) {
    return fail('Choose a valid training date.');
  }
  try {
    // The employee and the linked training (when chosen) must belong to this company.
    const { data: employee, error: employeeError } = await ctx.db.from('users').select('id')
      .eq('company_id', ctx.companyId).eq('id', userId).limit(1);
    if (employeeError) return fail('Could not save the training record. Please try again.');
    if (!employee?.[0]) return fail('That employee is not part of this company.');
    if (trainingId) {
      const { data: training, error: trainingError } = await ctx.db.from('training').select('id, title')
        .eq('company_id', ctx.companyId).eq('id', trainingId).limit(1);
      if (trainingError) return fail('Could not save the training record. Please try again.');
      if (!training?.[0]) return fail('That training is not part of this company.');
      if (!title) title = String((training[0] as { title?: string }).title ?? '').trim().slice(0, 200);
    }
    if (title.length < 2) return fail('Enter the training name.');
    const { error } = await ctx.db.from('training_records').insert({
      company_id: ctx.companyId, user_id: userId, training_id: trainingId, title,
      hours: Math.round(hours * 100) / 100, venue, trainer, held_on: heldOn, status
    });
    if (error) return fail('Could not save the training record. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/training-records');
  return ok(`Training record "${title}" saved.`);
}

export async function addReward(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const title = text(form, 'title', 200);
  const description = text(form, 'description', 1000) || null;
  const recipientId = uuidOrNull(text(form, 'recipient_user_id'));
  const locationId = uuidOrNull(text(form, 'location_id'));
  if (title.length < 3) return fail('Enter a recognition title.');
  try {
    const { error } = await ctx.db.from('rewards').insert({ company_id: ctx.companyId, title, description, recipient_user_id: recipientId, location_id: locationId, status: 'published' });
    if (error) return fail('Could not add the reward. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/rewards');
  return ok(`Reward "${title}" added.`);
}

export async function addEvent(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const title = text(form, 'title', 200);
  const description = text(form, 'description', 1000) || null;
  const locationId = uuidOrNull(text(form, 'location_id'));
  const startsAt = text(form, 'starts_at', 40);
  if (title.length < 3) return fail('Enter an event title.');
  const startsAtIso = startsAt ? new Date(startsAt).toISOString() : null;
  if (startsAt && Number.isNaN(new Date(startsAt).getTime())) return fail('Enter a valid date and time.');
  try {
    const { error } = await ctx.db.from('events').insert({ company_id: ctx.companyId, title, description, location_id: locationId, starts_at: startsAtIso, status: 'published' });
    if (error) return fail('Could not add the event. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/events');
  return ok(`Event "${title}" added.`);
}

export async function addCircular(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const title = text(form, 'title', 200);
  const body = text(form, 'body', 2000) || null;
  const kind = form.get('kind') === 'notice' ? 'notice' : 'circular';
  const publish = form.get('publish') === 'on';
  if (title.length < 3) return fail('Enter a title.');
  try {
    const { error } = await ctx.db.from('circulars').insert({ company_id: ctx.companyId, title, body, kind, is_published: publish });
    if (error) return fail('Could not save. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/circulars');
  return ok(`${kind === 'notice' ? 'Notice' : 'Circular'} "${title}" ${publish ? 'published' : 'saved as draft'}.`);
}

export async function setCircularPublished(form: FormData): Promise<void> {
  const ctx = await guarded();
  const id = String(form.get('id') ?? '');
  const publish = form.get('publish') === 'true';
  if (!ctx || !UUID_RE.test(id)) return;
  try { await ctx.db.from('circulars').update({ is_published: publish }).eq('company_id', ctx.companyId).eq('id', id); } catch { /* unavailable */ }
  revalidatePath('/company-admin/circulars');
}

export async function addLocation(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const name = text(form, 'name', 120);
  const code = text(form, 'code', 20).toUpperCase() || null;
  const region = text(form, 'region', 120) || null;
  const emergencyNumber = text(form, 'emergency_number', 30) || null;
  if (name.length < 2) return fail('Enter the location name.');
  if (code && !/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(code)) return fail('Location code: 2–20 letters/numbers/dash.');
  try {
    const { error } = await ctx.db.from('locations').insert({ company_id: ctx.companyId, name, code, region, emergency_number: emergencyNumber });
    if (error) return fail(error.code === '23505' ? 'That location name or code already exists.' : 'Could not add the location. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/locations');
  return ok(`Location "${name}" added.`);
}

export async function setLocationActive(form: FormData): Promise<void> {
  const ctx = await guarded();
  const id = String(form.get('id') ?? '');
  const active = form.get('active') === 'true';
  if (!ctx || !UUID_RE.test(id)) return;
  try { await ctx.db.from('locations').update({ active }).eq('company_id', ctx.companyId).eq('id', id); } catch { /* unavailable */ }
  revalidatePath('/company-admin/locations');
}

export async function addDepartment(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const name = text(form, 'name', 120);
  const locationId = uuidOrNull(text(form, 'location_id'));
  if (name.length < 2) return fail('Enter the department name.');
  try {
    const { error } = await ctx.db.from('departments').insert({ company_id: ctx.companyId, name, location_id: locationId });
    if (error) return fail(error.code === '23505' ? 'That department already exists.' : 'Could not add the department. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/departments');
  return ok(`Department "${name}" added.`);
}

export async function saveCompanySettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const settings = {
    about: text(form, 'about', 1000) || null,
    services: text(form, 'services', 1000) || null,
    address: text(form, 'address', 500) || null,
    email: text(form, 'email', 200) || null
  };
  try {
    // Update only the allowed columns; never overwrite logo or contact details.
    const { data, error } = await ctx.db.from('company_settings').update(settings).eq('company_id', ctx.companyId).select('company_id').maybeSingle();
    if (error) return fail('Could not save settings. Please try again.');
    if (!data) {
      const { error: insertError } = await ctx.db.from('company_settings').insert({ company_id: ctx.companyId, ...settings });
      if (insertError) return fail('Could not save settings. Please try again.');
    }
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin', 'layout');
  revalidatePath('/company-admin/settings');
  revalidatePath('/company-admin/company-profile');
  return ok('Company settings saved.');
}

export async function saveInjuryFreeStart(_prev: ActionState, form: FormData): Promise<ActionState> {
  const ctx = await guarded();
  if (!ctx) return fail('Company is not connected yet.');
  const id = String(form.get('location_id') ?? '');
  const date = String(form.get('start_date') ?? '');
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const parsed = new Date(date + 'T00:00:00Z');
  if (!UUID_RE.test(id) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date > today) return fail('Choose a valid date that is not in the future.');
  try {
    const { data, error } = await ctx.db.from('locations').update({ injury_free_start_date: date }).eq('company_id', ctx.companyId).eq('id', id).eq('active', true).select('id').maybeSingle();
    if (error || !data) return fail('Could not save the date. Please try again.');
  } catch { return fail('Service is not available right now.'); }
  revalidatePath('/company-admin/injury-free-days');
  return ok('Start date saved. The site counter will use this date.');
}
