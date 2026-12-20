import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { mayAccessAdmin } from '@/lib/admin-access';
import { companyFromHost, isSuperAdminHost } from '@/lib/tenant-host';

const LOGIN_PATH = '/company-admin/login';
const SUPER_LOGIN_PATH = '/super-admin/login';

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const companySlug = companyFromHost(request.headers.get('host'), process.env.TENANT_BASE_DOMAIN);
  const requestHeaders = new Headers(request.headers);
  if (companySlug) requestHeaders.set('x-company-slug', companySlug);

  // Subdomain tenancy: acme.example.com serves company "acme"'s worker portal.
  if (path === '/') {
    if (isSuperAdminHost(request.headers.get('host'))) {
      const url = request.nextUrl.clone();
      url.pathname = '/super-admin';
      url.search = '';
      const response = NextResponse.redirect(url);
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }
    if (!companySlug) return NextResponse.next();
    const url = request.nextUrl.clone();
    url.pathname = `/portal/${companySlug}`;
    const response = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }

  if (path === SUPER_LOGIN_PATH || path === LOGIN_PATH) {
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  }
  const isSuper = path.startsWith('/super-admin');
  const deny = () => { const url = request.nextUrl.clone(); url.pathname = isSuper ? SUPER_LOGIN_PATH : LOGIN_PATH; url.search = ''; const response = NextResponse.redirect(url); response.headers.set('Cache-Control', 'private, no-store'); return response; };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return deny();
  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Cache-Control', 'private, no-store');
  try {
    const client = createServerClient(url, key, { cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (items) => { for (const { name, value } of items) request.cookies.set(name, value); response = NextResponse.next({ request: { headers: requestHeaders } }); response.headers.set('Cache-Control', 'private, no-store'); for (const { name, value, options } of items) response.cookies.set(name, value, { ...options, httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' }); }
    }});
    const { data: identity, error: userError } = await client.auth.getUser();
    if (userError || !identity.user) return deny();
    if (isSuper) {
      const { data: isOwner, error: ownerError } = await client.rpc('is_super_admin');
      if (ownerError || isOwner !== true) return deny();
      return response;
    }
    const { data, error } = await client.rpc('current_admin_access');
    const access = Array.isArray(data) ? data[0] : null;
    const rawCompany = request.cookies.get('safetyos-company-id')?.value?.trim() ?? '';
    const activeCompanyId = rawCompany || undefined;
    if (error || !access || !mayAccessAdmin(access, activeCompanyId)) return deny();
    return response;
  } catch { return deny(); }
}
export const config = { matcher: ['/', '/company-admin/:path*', '/super-admin/:path*'] };
