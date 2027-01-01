/**
 * Install manifest for one company's portal.
 *
 * The installed app must reopen that company's portal, not the generic landing page, and carry
 * its name on the home screen. The Safex icons are shared by every company.
 *
 * Kept dependency-free so the test suite can load it directly.
 */
export type PortalManifest = {
  name: string;
  short_name: string;
  description: string;
  id: string;
  start_url: string;
  scope: string;
  display: 'standalone';
  background_color: string;
  theme_color: string;
  icons: { src: string; sizes: string; type: string; purpose: 'any' }[];
};

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Home-screen labels are truncated by the launcher; keep the short name short. */
const SHORT_NAME_LENGTH = 24;

export function portalManifestPath(slug: string): string {
  return `/portal/${slug}/manifest.webmanifest`;
}

/**
 * @param appName the full portal name (company name plus product name)
 * @param shortName the company's own short name, when it has published one
 * @param onCompanyHost true when the request came in on the company's own subdomain, where the
 *   portal lives at `/`; otherwise it lives at `/portal/<slug>`
 * @returns null for a slug that is not a valid company slug
 */
export function buildPortalManifest(input: { slug: string; appName: string; companyName: string; shortName?: string | null; onCompanyHost: boolean }): PortalManifest | null {
  if (!SLUG.test(input.slug) || input.slug.length > 100) return null;
  const home = input.onCompanyHost ? '/' : `/portal/${input.slug}`;
  const short = (input.shortName?.trim() || input.companyName.trim() || input.appName.trim()).slice(0, SHORT_NAME_LENGTH).trim();
  return {
    name: input.appName.trim(),
    short_name: short,
    description: `${input.appName.trim()} · Site-aware safety reporting and alerts`,
    // A stable id per company keeps two companies' installs separate on one device.
    id: `/portal/${input.slug}`,
    start_url: home,
    scope: input.onCompanyHost ? '/' : `/portal/${input.slug}`,
    display: 'standalone',
    background_color: '#f4f6f9',
    theme_color: '#0f2540',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
    ]
  };
}
