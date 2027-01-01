'use server';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { sessionClient } from '@/lib/server/supabase-auth';

export type SuperAdminLoginState = { error: string };

/** Authenticate the platform owner (email + password). No company context. */
export async function superAdminLogin(_previous: SuperAdminLoginState, form: FormData): Promise<SuperAdminLoginState> {
  const email = String(form.get('email') ?? '').trim().toLowerCase();
  const password = String(form.get('password') ?? '');
  if (!email || email.length > 254 || !password || password.length > 1024) {
    return { error: 'Enter a valid email and password.' };
  }
  const origin = (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
  const supabase = await sessionClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    console.warn(`[super-admin] failed login for ${email} from ${origin}`);
    return { error: 'Invalid email or password.' };
  }
  const { data: isOwner, error: ownerError } = await supabase.rpc('is_super_admin');
  if (ownerError || isOwner !== true) {
    await supabase.auth.signOut();
    return { error: ownerError ? 'Unable to verify platform access. Please try again.' : 'This account is not a platform administrator.' };
  }
  redirect('/super-admin/dashboard');
}

export async function superAdminSignOut(): Promise<void> {
  const supabase = await sessionClient();
  await supabase.auth.signOut();
  redirect('/super-admin/login');
}
