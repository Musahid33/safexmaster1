/**
 * Subdomain-based tenancy: resolves the company slug from the request host.
 * acme.safex.app -> "acme" (when TENANT_BASE_DOMAIN=safex.app)
 * acme.localhost -> "acme" (local development)
 * Apex domain, reserved subdomains, IPs and unknown hosts -> null.
 */
const RESERVED = new Set(['www', 'app', 'api', 'admin', 'super', 'superadmin', 'mail', 'support', 'portal']);

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

function validSubdomain(value: string): boolean {
  return value.length <= 63 && SLUG_RE.test(value) && !value.includes('.') && !RESERVED.has(value);
}

export function companyFromHost(host: string | null | undefined, baseDomain?: string | null): string | null {
  if (!host) return null;
  const hostname = host.split(':')[0].toLowerCase().trim();
  if (!hostname || hostname === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return null;

  const base = (baseDomain ?? '').toLowerCase().trim();
  if (base) {
    if (hostname === base || !hostname.endsWith(`.${base}`)) return null;
    const sub = hostname.slice(0, -(base.length + 1));
    return validSubdomain(sub) ? sub : null;
  }
  if (hostname.endsWith('.localhost')) {
    const sub = hostname.slice(0, -'.localhost'.length);
    return validSubdomain(sub) ? sub : null;
  }
  return null;
}

/** The dedicated platform host is not a company tenant. */
export function isSuperAdminHost(host: string | null | undefined): boolean {
  const base = (process.env.TENANT_BASE_DOMAIN || 'safex.us.cc').trim().toLowerCase();
  return (host ?? '').split(':')[0].trim().toLowerCase() === `super.${base}`;
}
