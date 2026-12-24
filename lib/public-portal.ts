import type { Site, SiteStats } from './types';

export type PublicCompanyProfile = { shortName: string | null; logoPath: string | null; about: string | null; services: string | null; address: string | null; email: string | null; mobile: string | null };
export type PublicPortal = { companyId: string; companySlug: string; companyName: string; sites: Site[]; profile: PublicCompanyProfile | null };

/** Only HTTPS or truly same-origin root-relative logo URLs are rendered. */
export function publicLogoUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const input = value.trim();
  if (!input || /[\\\r\n\0]/.test(input) || input.startsWith('//')) return null;
  try {
    if (input.startsWith('/')) {
      const url = new URL(input, 'https://safex.invalid');
      return url.origin === 'https://safex.invalid' ? `${url.pathname}${url.search}${url.hash}` : null;
    }
    const url = new URL(input);
    return url.protocol === 'https:' ? url.href : null;
  } catch { return null; }
}

function parseProfile(value: unknown): PublicCompanyProfile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const p = value as Record<string, unknown>;
  const field = (v: unknown, max: number) => typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : null;
  return { shortName: field(p.shortName, 40), logoPath: publicLogoUrl(p.logoPath), about: field(p.about, 1000), services: field(p.services, 1000), address: field(p.address, 1000), email: field(p.email, 320), mobile: field(p.mobile, 50) };
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_STAT = 1_000_000_000;
export function validPortalSlug(value: string): boolean { return value.length <= 100 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value); }

function validCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_STAT;
}

/**
 * Per-site counters are optional: a data source that has not been migrated yet simply
 * omits them. A malformed stats block is dropped instead of rejecting the whole portal.
 */
export function parseSiteStats(value: unknown): SiteStats | null {
  if (!value || typeof value !== 'object') return null;
  const stats = value as Record<string, unknown>;
  const days = stats.daysWithoutInjury;
  if (days !== null && !validCount(days)) return null;
  if (!validCount(stats.nearMissCount) || !validCount(stats.safetyObservationCount) || !validCount(stats.trainingCount)) return null;
  return {
    daysWithoutInjury: days ?? null,
    nearMissCount: stats.nearMissCount,
    safetyObservationCount: stats.safetyObservationCount,
    trainingCount: stats.trainingCount
  };
}

export function parsePublicPortal(value: unknown, expectedSlug: string): PublicPortal | null {
  if (!value || typeof value !== 'object' || !validPortalSlug(expectedSlug)) return null;
  const item = value as Record<string, unknown>;
  if (typeof item.companyId !== 'string' || !uuid.test(item.companyId) || item.companySlug !== expectedSlug || typeof item.companyName !== 'string' || !item.companyName.trim() || !Array.isArray(item.sites)) return null;
  const sites: Site[] = [];
  for (const entry of item.sites) {
    if (!entry || typeof entry !== 'object') return null;
    const site = entry as Record<string, unknown>;
    if (typeof site.id !== 'string' || !uuid.test(site.id) || typeof site.name !== 'string' || !site.name.trim() || typeof site.region !== 'string' || (site.sosNumber !== null && typeof site.sosNumber !== 'string')) return null;
    if (sites.some((s) => s.id === site.id)) return null;
    sites.push({ id: site.id, name: site.name, region: site.region, sosNumber: site.sosNumber, stats: site.stats === undefined ? null : parseSiteStats(site.stats) });
  }
  return { companyId: item.companyId, companySlug: expectedSlug, companyName: item.companyName, sites, profile: parseProfile(item.profile) };
}
