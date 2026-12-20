import { GlobalExpiryAlerts } from '@/app/company-admin/components/GlobalExpiryAlerts';
import { SupportPage } from '@/app/company-admin/components/SupportPage';
import { InjuryFreeDays } from '@/app/company-admin/components/InjuryFreeDays';
import { notFound } from 'next/navigation';
import { CompanyShell } from '@/app/company-admin/components/CompanyShell';
import { CompanyPage, SectionComingSoon } from '@/app/company-admin/components/CompanyPage';
import { DashboardPage } from '@/app/company-admin/components/DashboardPage';
import { EmployeeManagement } from '@/app/company-admin/components/EmployeeManagement';
import { ReportListPage } from '@/app/company-admin/components/ReportListPage';
import { CircularsPage, EventsPage, RewardsPage, TrainingPage } from '@/app/company-admin/components/ContentPages';
import { DepartmentsPage, LocationsPage } from '@/app/company-admin/components/OrgPages';
import { AnalyticsPage, CompanyProfilePage, NotificationsPage, RolesPage } from '@/app/company-admin/components/InfoPages';
import { getCompanyPage } from '@/app/company-admin/config';
import '@/app/company-admin/admin-console.css';
import '@/app/company-admin/company-admin.css';

export const metadata = { title: 'Company Admin Design Preview | SafetyOS' };

/** Isolated, unauthenticated design preview. Never fetches tenant data. */
export default async function CompanyPreviewSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const page = getCompanyPage(section);
  if (!page) notFound();
  let content: React.ReactNode;
  switch (section) {
    case 'global-expiry-alerts': content = <GlobalExpiryAlerts rows={[]} locations={[]} preview />; break;
    case 'dashboard': content = <DashboardPage data={null} selectedLocation="all" preview />; break;
    case 'employees': case 'employee-passport': content = <EmployeeManagement directory={null} passportView={section === 'employee-passport'} />; break;
    case 'safety-management': case 'all-safety-reports': case 'near-miss': case 'hazard': case 'safety-observation': case 'reports': case 'feedback-suggestions': case 'grievances-speak-up':
      content = <ReportListPage title={page.title} eyebrow={page.group} description={page.description} reports={null} />; break;
    case 'training': content = <TrainingPage rows={null} locations={[]} />; break;
    case 'rewards': content = <RewardsPage rows={null} locations={[]} employees={[]} />; break;
    case 'events': content = <EventsPage rows={null} locations={[]} />; break;
    case 'circulars': content = <CircularsPage rows={null} />; break;
    case 'locations': content = <LocationsPage rows={null} />; break;
    case 'departments': content = <DepartmentsPage rows={null} locations={[]} />; break;
    case 'roles': content = <RolesPage rows={null} />; break;
    case 'notifications': content = <NotificationsPage rows={null} />; break;
    case 'analytics': content = <AnalyticsPage data={null} />; break;
    case 'injury-free-days': content = <InjuryFreeDays sites={null} />; break;
    case 'support': content = <SupportPage />; break;
    case 'settings': content = <CompanyPage page={page} />; break;
    case 'company-profile': content = <CompanyProfilePage settings={null} />; break;
    case 'profile': content = <CompanyPage page={page} />; break;
    default: content = (page.group === 'TRAINING MANAGEMENT' || page.group === 'DOCUMENT VAULT / LIBRARY' || page.slug === 'safety-alerts' || page.slug === 'daily-dm' || page.slug === 'life-saving-rules' || page.slug === 'accident-incident') ? <SectionComingSoon page={page} /> : <CompanyPage page={page} />;
  }
  return <CompanyShell>{content}</CompanyShell>;
}
