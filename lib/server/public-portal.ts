import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { parsePublicPortal, validPortalSlug, type PublicPortal } from '@/lib/public-portal';
import { parsePublicContent, type PublicContent } from '@/lib/public-content';

export async function loadPublicPortal(slug: string): Promise<PublicPortal | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !validPortalSlug(slug)) return null;
  try {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) } });
    const { data, error } = await client.rpc('get_public_portal', { p_slug: slug });
    return error ? null : parsePublicPortal(data, slug);
  } catch { return null; }
}

/**
 * Published content for a portal that `loadPublicPortal` already resolved. Returns null when
 * the content cannot be read (the page then shows its empty states, never another company's
 * rows); the payload is re-checked against the resolved company before it is used.
 */
export async function loadPublicContent(portal: PublicPortal): Promise<PublicContent | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  try {
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) } });
    const { data, error } = await client.rpc('get_public_portal_content', { p_slug: portal.companySlug });
    return error ? null : parsePublicContent(data, portal.companyId, portal.companySlug, portal.sites.map((site) => site.id));
  } catch { return null; }
}
