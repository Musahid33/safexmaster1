import { loadPublicPortal } from '@/lib/server/public-portal';
import { buildPortalManifest } from '@/lib/portal-manifest';
import { portalName } from '@/lib/portal-branding';
import { companyFromHost } from '@/lib/tenant-host';

// Company names change and companies can be unpublished; never serve a cached manifest.
export const dynamic = 'force-dynamic';

/** The install manifest for one company's portal: its name, and its own start page. */
export async function GET(request: Request, { params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const portal = await loadPublicPortal(company);
  if (!portal) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  const onCompanyHost = companyFromHost(request.headers.get('host'), process.env.TENANT_BASE_DOMAIN) === portal.companySlug;
  const manifest = buildPortalManifest({
    slug: portal.companySlug, appName: portalName(portal.companyName), companyName: portal.companyName,
    shortName: portal.profile?.shortName, onCompanyHost
  });
  if (!manifest) return new Response('Not found', { status: 404, headers: { 'Cache-Control': 'private, no-store' } });
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'private, no-store' }
  });
}
