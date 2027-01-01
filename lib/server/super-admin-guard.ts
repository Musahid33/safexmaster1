import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { sessionClient } from './supabase-auth';

export type VerifiedSuperAdminContext = {
  authUserId: string;
  name: string;
  email: string;
};

const LOGIN_PATH = '/super-admin/login';

async function verify(): Promise<VerifiedSuperAdminContext | null> {
  try {
  const client = await sessionClient();
  const { data: identity, error } = await client.auth.getUser();
  if (error || !identity.user) return null;
   const { data: isOwner, error: ownerError } = await client.rpc('is_super_admin');
   if (ownerError || isOwner !== true) return null;
   const name = typeof identity.user.user_metadata?.display_name === 'string'
     ? identity.user.user_metadata.display_name
     : 'Super Admin';
   return { authUserId: identity.user.id, name, email: identity.user.email ?? '' };
  } catch {
    return null;
  }
}

const cachedVerify = cache(verify);

export async function getSuperAdminAccess(): Promise<VerifiedSuperAdminContext | null> {
  return cachedVerify();
}

export async function requireSuperAdminAccess(): Promise<VerifiedSuperAdminContext> {
  const context = await cachedVerify();
  if (!context) redirect(LOGIN_PATH);
  return context;
}
