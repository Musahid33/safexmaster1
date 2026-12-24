import { cookies } from 'next/headers';
import { loadLocations } from '@/lib/server/console-data';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { privilegedClient } from '@/lib/server/supabase-auth';
import { safeResourceUrl } from '@/lib/safe-url';
import { loadAddonAccess } from '@/lib/server/addons';
import { CompanyShell } from '../components/CompanyShell';

export const dynamic = 'force-dynamic';

export default async function CompanySectionLayout({ children }: { children: React.ReactNode }) {
  const { activeCompanyId } = await requireAdminAccess();
  let companyName: string | null = null;
  let logoUrl: string | null = null;
  if (activeCompanyId) {
    try {
      const { data, error } = await privilegedClient().from('companies').select('name').eq('id', activeCompanyId).maybeSingle();
      if (!error && typeof data?.name === 'string') companyName = data.name.trim() || null;
      const { data: settings } = await privilegedClient().from('company_settings').select('logo_url').eq('company_id', activeCompanyId).maybeSingle();
      const safeLogo = safeResourceUrl(settings?.logo_url);
      if (safeLogo?.startsWith('https://')) logoUrl = safeLogo;
    } catch {
      // A lookup failure must never substitute another tenant's name.
    }
  }
  const locations = (await loadLocations(activeCompanyId))?.filter(l => l.active).map(l => ({ id: l.id, name: l.name })) ?? [];
  const requested = (await cookies()).get('console-location')?.value;
  const selectedLocation = locations.some(l => l.id === requested) ? requested! : 'all';
  return <CompanyShell addonAccess={await loadAddonAccess(activeCompanyId)} companyName={companyName} logoUrl={logoUrl} locations={locations} selectedLocation={selectedLocation}>{children}</CompanyShell>;
}
