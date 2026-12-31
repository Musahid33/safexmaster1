import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import SafexHome from '@/app/page';
import PortalProvider from '@/app/components/PortalProvider';
import { loadPublicContent, loadPublicPortal } from '@/lib/server/public-portal';
import { portalManifestPath } from '@/lib/portal-manifest';
import { portalName } from '@/lib/portal-branding';

// Never statically cache tenant metadata between companies or across publication changes.
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// One lookup per request, shared by the metadata and the page.
const getPortal = cache(loadPublicPortal);

/** The browser tab, the installed app and the home-screen icon carry this company's name. */
export async function generateMetadata({ params }: { params: Promise<{ company: string }> }): Promise<Metadata> {
  const { company } = await params;
  const portal = await getPortal(company);
  if (!portal) return {};
  const appName = portalName(portal.companyName);
  return {
    title: appName,
    applicationName: appName,
    openGraph: { title: appName, description: 'Site-aware safety reporting and alerts' },
    manifest: portalManifestPath(portal.companySlug),
    appleWebApp: { capable: true, title: appName, statusBarStyle: 'black-translucent' }
  };
}

export default async function CompanyPortal({ params }: { params: Promise<{ company: string }> }) {
  const { company } = await params;
  const portal = await getPortal(company);
  if (!portal) notFound();
  // Content is loaded only after the company is resolved, and is checked against it.
  const content = await loadPublicContent(portal);
  return <PortalProvider portal={portal} content={content}><SafexHome /></PortalProvider>;
}
