import { loadCompanies, loadCompanyAddons } from '@/lib/server/super-admin-data';
import { SubscriptionsTable } from '../components/CompanyTables';

export const dynamic = 'force-dynamic';

export default async function SubscriptionsPage() {
  const [rows, addons] = await Promise.all([loadCompanies(), loadCompanyAddons()]);
  return <SubscriptionsTable rows={rows} addons={addons} />;
}
