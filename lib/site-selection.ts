/** A tenant-scoped key prevents a saved site from being reused by another tenant. */
export function siteStorageKey(tenantId: string): string {
  return `safex-active-site:${encodeURIComponent(tenantId)}`;
}

export function validSavedSiteId(savedId: string | null, sites: readonly { id: string }[]): string | null {
  return savedId && sites.some((site) => site.id === savedId) ? savedId : null;
}

/** Select a sole site automatically; otherwise use only a valid saved selection. */
export function initialSiteId(savedId: string | null, sites: readonly { id: string }[]): string | null {
  return sites.length === 1 ? sites[0].id : validSavedSiteId(savedId, sites);
}

/** Client-side display filter only. Future services must also enforce tenant/site authorization. */
export function forSelectedSite<T extends { siteId: string | null }>(items: readonly T[], siteId: string | null | undefined): T[] {
  return siteId ? items.filter((item) => item.siteId === siteId) : [];
}

/**
 * Short label for a site inside a dense table: "West Bokaro (WBD)" -> "WBD".
 *
 * A report row already carries the area ("Dumper Workshop"), so the location column only has
 * to say which site — the short code the site publishes in brackets, or the first letters of
 * its name when no code exists. The full name stays available as a title/aria label.
 */
export function siteShortName(site: { name: string; code?: string | null } | null | undefined): string {
  if (!site) return '';
  const code = (site.code ?? '').trim();
  if (code) return code;
  const bracket = site.name.match(/\(([^)]+)\)\s*$/);
  if (bracket) return bracket[1].trim();
  const words = site.name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1) return words.map((word) => word[0]).join('').toUpperCase().slice(0, 4);
  return site.name.trim();
}
