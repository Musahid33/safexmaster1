import { addonEnabled } from '@/lib/server/addons';
import { redirect } from 'next/navigation';
import { GlobalExpiryAlerts } from '../components/GlobalExpiryAlerts';
import { loadExpiryRecords } from '@/lib/server/expiry-records';
import { cookies } from 'next/headers';
import { SupportPage } from '../components/SupportPage';
import { notFound } from 'next/navigation';
import { requireAdminAccess } from '@/lib/server/admin-guard';
import { loadDashboard } from '@/lib/server/dashboard-stats';
import { loadInjuryFreeSites } from '@/lib/server/console-data';
import { InjuryFreeDays } from '../components/InjuryFreeDays';
import { loadEmployees } from '@/lib/server/employees';
import {
  loadAdminProfile, loadAnalytics, loadCirculars, loadCompanySettings, loadDepartments,
  loadEvents, loadLocations, loadNotifications, loadReports, loadRewards, loadRoles, loadTraining, loadTrainingRecords,
  type ReportFamily
} from '@/lib/server/console-data';
import { getCompanyPage } from '../config';
import { CompanyPage, SectionComingSoon } from '../components/CompanyPage';
import { DashboardPage } from '../components/DashboardPage';
import { MyProfile } from '../components/MyProfile';
import { EmployeeManagement } from '../components/EmployeeManagement';
import { ReportListPage } from '../components/ReportListPage';
import { CircularsPage, EventsPage, RewardsPage, TrainingPage, TrainingRecordsPage } from '../components/ContentPages';
import { DepartmentsPage, LocationsPage } from '../components/OrgPages';
import { AnalyticsPage, CompanyProfilePage, NotificationsPage, RolesPage, SettingsPage } from '../components/InfoPages';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const REPORT_PAGES: Record<string, { family: ReportFamily; title: string; description: string }> = {
  'safety-management': { family: 'all', title: 'Safety Management', description: 'All safety reports across your company.' },
  'all-safety-reports': { family: 'all', title: 'All Safety Reports', description: 'All reports across your company.' },
  'near-miss': { family: 'near-miss', title: 'Near Miss', description: 'Near miss reports from your locations.' },
  'hazard': { family: 'hazard', title: 'Hazard', description: 'Hazards reported across your company.' },
  'safety-observation': { family: 'observation', title: 'Safety Observation', description: 'Safety observations from your teams.' },
  'feedback-suggestions': { family: 'feedback-suggestions', title: 'Feedback & Suggestions', description: 'Feedback and suggestions from your team.' },
  'grievances-speak-up': { family: 'grievances-speak-up', title: 'Grievances & Speak Up', description: 'Review reports submitted by your team.' }
};

export default async function CompanySection({ params, searchParams }: { params: Promise<{ section: string }>; searchParams: Promise<{ loc?: string }> }) {
  const context = await requireAdminAccess();
  const { section } = await params;
  const page = getCompanyPage(section);
  if (!page) notFound();
  const companyId = context.activeCompanyId;
  const requestedLocation = (await cookies()).get('console-location')?.value;
  const availableLocations = await loadLocations(companyId);
  const locationId = availableLocations?.some(l => l.active && l.id === requestedLocation) ? requestedLocation! : null;

  if (section === 'salary-management') redirect('/salary-management/login');
  if (section === 'global-expiry-alerts') {
    if (!await addonEnabled(companyId, 'notification_engine')) return <section className="owner-card"><div className="owner-empty"><h3>Notification and Alert Engine is locked</h3><p>Contact the platform administrator to enable this add-on.</p></div></section>;
    return <GlobalExpiryAlerts rows={await loadExpiryRecords(companyId, locationId)} locations={(availableLocations ?? []).filter(l => l.active).map(l => ({ id: l.id, name: l.name }))} />;
  }

  if (page.kind === 'dashboard') {
    const data = await loadDashboard(companyId, locationId);
    return <DashboardPage data={data} selectedLocation={locationId ?? 'all'} />;
  }
  if (section === 'employees' || section === 'employee-passport') {
    return <EmployeeManagement directory={await loadEmployees(companyId, locationId)} passportView={section === 'employee-passport'} />;
  }
  if (section in REPORT_PAGES) {
    const config = REPORT_PAGES[section];
    return <ReportListPage title={config.title} eyebrow="SAFETY MANAGEMENT" description={config.description} reports={await loadReports(companyId, config.family, locationId)} />;
  }
  if (section === 'training') {
    return <TrainingPage rows={await loadTraining(companyId)} />;
  }
  if (section === 'training-videos') {
    return <TrainingPage rows={await loadTraining(companyId)} fixedKind="video" />;
  }
  if (section === 'training-modules') {
    return <TrainingPage rows={await loadTraining(companyId)} fixedKind="module" />;
  }
  if (section === 'training-records') {
    const [rows, directory, trainingRows] = await Promise.all([loadTrainingRecords(companyId), loadEmployees(companyId), loadTraining(companyId)]);
    return <TrainingRecordsPage
      rows={rows}
      employees={(directory?.employees ?? []).filter((employee) => !employee.archived).map((employee) => ({ id: employee.id, name: `${employee.name} (${employee.code})` }))}
      trainings={(trainingRows ?? []).map((training) => ({ id: training.id, name: training.title }))}
    />;
  }
  if (section === 'rewards') {
    const [rows, directory] = await Promise.all([loadRewards(companyId, locationId), loadEmployees(companyId, locationId)]);
    return <RewardsPage rows={rows} locations={(directory?.locations ?? []).map((l) => ({ id: l.id, name: l.name }))} employees={(directory?.employees ?? []).filter((e) => !e.archived).map((e) => ({ id: e.id, name: `${e.name} (${e.code})` }))} />;
  }
  if (section === 'events') {
    return <EventsPage rows={await loadEvents(companyId, locationId)} locations={(await loadLocations(companyId))?.map((l) => ({ id: l.id, name: l.name })) ?? []} />;
  }
  if (section === 'circulars') {
    return <CircularsPage rows={await loadCirculars(companyId)} />;
  }
  if (section === 'locations') {
    return <LocationsPage rows={await loadLocations(companyId)} />;
  }
  if (section === 'departments') {
    const [rows, locationRows] = await Promise.all([loadDepartments(companyId), loadLocations(companyId)]);
    return <DepartmentsPage rows={rows} locations={(locationRows ?? []).map((l) => ({ id: l.id, name: l.name }))} />;
  }
  if (section === 'roles') {
    return <RolesPage rows={await loadRoles(companyId)} />;
  }
  if (section === 'notifications') {
    return <NotificationsPage rows={await loadNotifications(companyId)} />;
  }
  if (section === 'analytics') {
    return <AnalyticsPage data={await loadAnalytics(companyId)} />;
  }
  if (section === 'injury-free-days') return <InjuryFreeDays sites={await loadInjuryFreeSites(companyId)} />;
  if (section === 'support') return <SupportPage />;
  if (section === 'settings') {
    return <SettingsPage settings={await loadCompanySettings(companyId)} />;
  }
  if (section === 'company-profile') {
    return <CompanyProfilePage settings={await loadCompanySettings(companyId)} />;
  }
  if (section === 'profile') {
    return <MyProfile profile={await loadAdminProfile(companyId, context.userId)} />;
  }
  return (page.group === 'TRAINING MANAGEMENT' || page.group === 'DOCUMENT VAULT / LIBRARY' || page.slug === 'safety-alerts' || page.slug === 'daily-dm' || page.slug === 'life-saving-rules' || page.slug === 'accident-incident') ? <SectionComingSoon page={page} /> : <CompanyPage page={page} />;
}
