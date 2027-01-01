/** DNS labels are limited to 63 ASCII characters. */
export function companySlugFromName(name: string): string {
  return name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63).replace(/-+$/, '');
}
export function companyPortalUrl(slug: string): string | null {
  if (!slug || slug.length > 63 || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const base = (process.env.NEXT_PUBLIC_TENANT_BASE_DOMAIN || process.env.TENANT_BASE_DOMAIN || 'safex.us.cc').trim();
  return `https://${base}/portal/${slug}`;
}
