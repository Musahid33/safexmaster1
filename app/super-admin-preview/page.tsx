import { notFound } from 'next/navigation';
import { SuperAdminShell } from '@/app/super-admin/(console)/components/SuperAdminShell';
import { SuperAdminDashboardView } from '@/app/super-admin/(console)/dashboard/page';
import '@/app/company-admin/admin-console.css';
import '@/app/super-admin/(console)/profile.css';

export const dynamic = 'force-dynamic';

/** Display-only preview: no login bypass and no real company data. */
export default function SuperAdminPreview() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <SuperAdminShell adminName="Platform Owner" email="Design preview">
    <div role="status" style={{ background: '#fff7df', border: '1px solid #f4d98e', borderRadius: 10, padding: '12px 16px', marginBottom: 20, color: '#775006', fontSize: 13 }}>
      Design preview only — no real login or company data. Navigation to protected pages requires authentication.
    </div>
    <SuperAdminDashboardView stats={null} companies={null} adminName="Platform Owner" />
  </SuperAdminShell>;
}
