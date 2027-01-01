import { Award, Bell, BookOpen, Building2, CalendarDays, ChartNoAxesCombined, ClipboardList, FileText, GraduationCap, LayoutDashboard, MapPin, Megaphone, Search, Settings, ShieldAlert, ShieldCheck, TriangleAlert, UserRound, UsersRound, type LucideIcon } from 'lucide-react';

type Kind = 'dashboard' | 'list' | 'settings';
export type CompanyAdminPage = { slug: string; title: string; description: string; group: string; icon: LucideIcon; kind: Kind; columns?: string[]; action?: string; fields?: string[]; subtitle?: string; hidden?: boolean };
export const companyPages: CompanyAdminPage[] = [
  { slug: 'dashboard', title: 'Dashboard', description: 'Your company workspace, at a glance.', group: 'WORKSPACE', icon: LayoutDashboard, kind: 'dashboard' },
  { slug: 'analytics', title: 'Insights', description: 'Explore reports and activity across your company workspace.', group: 'INSIGHTS', icon: ChartNoAxesCombined, kind: 'list', action: 'Export', columns: ['Report', 'Location', 'Period', 'Status'] },
  { slug: 'employees', title: 'Master Employee', description: 'Create and manage the company employee master list.', group: 'EMPLOYEE MANAGEMENT', icon: UsersRound, kind: 'list', action: 'Add Employee', columns: ['Employee', 'Employee code', 'Department', 'Location', 'Status'] },
  { slug: 'employee-passport', title: 'Employee Passport', description: 'Find employees and view their safety passports.', group: 'EMPLOYEE MANAGEMENT', icon: UserRound, kind: 'list' },
  { slug: 'locations', hidden: true, title: 'Locations', description: 'View the locations associated with your company.', group: 'COMPANY', icon: MapPin, kind: 'list', action: 'Add location', columns: ['Location', 'Region', 'Emergency contact', 'Status'] },
  { slug: 'departments', hidden: true, title: 'Departments', description: 'View your company departments and their locations.', group: 'COMPANY', icon: Building2, kind: 'list', action: 'Add department', columns: ['Department', 'Location', 'Employees', 'Status'] },
  { slug: 'roles', title: 'Roles & Permissions', description: 'Review access information for your company workspace.', group: 'MORE', icon: ShieldCheck, kind: 'list', action: 'Add role', columns: ['Role', 'Description', 'Assigned users', 'Status'] },
  { slug: 'safety-management', title: 'Safety Management', description: 'Review safety activity across your company.', group: 'SAFETY MANAGEMENT', icon: ClipboardList, kind: 'list', columns: ['Reference', 'Type', 'Location', 'Date', 'Status'] },
  { slug: 'all-safety-reports', title: 'All Safety Reports', description: 'View all reports across your company.', group: 'SAFETY MANAGEMENT', icon: ClipboardList, kind: 'list', columns: ['Reference', 'Type', 'Location', 'Date', 'Status'] },
  { slug: 'near-miss', title: 'Near Miss', description: 'Review near miss reports from your locations.', group: 'SAFETY MANAGEMENT', icon: ShieldAlert, kind: 'list', columns: ['Reference', 'Location', 'Reported', 'Date', 'Status'] },
  { slug: 'hazard', title: 'Hazard', description: 'Review hazards reported across your company.', group: 'SAFETY MANAGEMENT', icon: TriangleAlert, kind: 'list', columns: ['Reference', 'Hazard', 'Location', 'Date', 'Status'] },
  { slug: 'safety-observation', title: 'Safety Observation', description: 'View safety observations from your teams.', group: 'SAFETY MANAGEMENT', icon: Search, kind: 'list', columns: ['Reference', 'Observation', 'Location', 'Date', 'Status'] },
  { slug: 'accident-incident', title: 'Accident / Incident', subtitle: 'LTI, Fatal, Fire etc.', description: 'Accident and incident categories including LTI, Fatal and Fire.', group: 'SAFETY MANAGEMENT', icon: TriangleAlert, kind: 'list' },
  { slug: 'grievances-speak-up', title: 'Grievances & Speak Up', description: 'Review grievances and speak up reports.', group: 'SAFETY MANAGEMENT', icon: ShieldAlert, kind: 'list', columns: ['Reference', 'Type', 'Location', 'Date', 'Status'] },
  { slug: 'feedback-suggestions', title: 'Feedback & Suggestions', description: 'Review feedback and suggestions from your team.', group: 'SAFETY MANAGEMENT', icon: ClipboardList, kind: 'list', columns: ['Reference', 'Type', 'Location', 'Date', 'Status'] },
  { slug: 'training', title: 'Training Management', description: 'View the training available to your workforce.', group: 'TRAINING MANAGEMENT', icon: GraduationCap, kind: 'list', action: 'Create Training', columns: ['Training', 'Type', 'Location', 'Updated', 'Status'] },
  { slug: 'training-records', title: 'View Training Records', description: 'View employee training records.', group: 'TRAINING MANAGEMENT', icon: ClipboardList, kind: 'list' },
  { slug: 'training-modules', title: 'Training Modules', description: 'Manage training modules.', group: 'TRAINING MANAGEMENT', icon: BookOpen, kind: 'list' },
  { slug: 'training-videos', title: 'Training Videos', description: 'Manage training videos.', group: 'TRAINING MANAGEMENT', icon: GraduationCap, kind: 'list' },
  { slug: 'sop-training-mapping', title: 'SOP Training Mapping', description: 'Map SOPs to training.', group: 'TRAINING MANAGEMENT', icon: FileText, kind: 'list' },
  { slug: 'sop-swp', title: 'SOP / SWP', description: 'Standard operating and safe work procedures.', group: 'DOCUMENT VAULT / LIBRARY', icon: FileText, kind: 'list' },
  { slug: 'risk-assessment', title: 'Risk Assessment', description: 'Company risk assessments.', group: 'DOCUMENT VAULT / LIBRARY', icon: ShieldAlert, kind: 'list' },
  { slug: 'policies', title: 'Policies & Procedures', description: 'HSE, wages, leave, environment and reporting policies.', group: 'DOCUMENT VAULT / LIBRARY', icon: FileText, kind: 'list' },
  { slug: 'documents', title: 'Compliance & Documents', description: 'TPI, calibration, MSDS and other compliance documents.', group: 'DOCUMENT VAULT / LIBRARY', icon: FileText, kind: 'list', action: 'Upload Document', columns: ['Document', 'Type', 'Location', 'Updated', 'Status'] },
  { slug: 'rewards', title: 'Reward & Recognition Gallery', description: 'View recognition across your company locations.', group: 'REWARD & RECOGNITION', icon: Award, kind: 'list', action: 'Add Reward', columns: ['Recognition', 'Recipient', 'Location', 'Date', 'Status'] },
  { slug: 'circulars', title: 'Circulars & Notices', description: 'View updates shared with your workforce.', group: 'COMMUNICATIONS', icon: Megaphone, kind: 'list', action: 'Publish Circular', columns: ['Title', 'Type', 'Location', 'Published', 'Status'] },
  { slug: 'events', title: 'Events', description: 'View company events and safety activities.', group: 'COMMUNICATIONS', icon: CalendarDays, kind: 'list', action: 'Add Event', columns: ['Event', 'Location', 'Date', 'Status'] },
  { slug: 'salary-management', title: 'Salary Management', description: 'Separate salary workspace for authorized payroll staff.', group: 'ADD-ON FEATURES', icon: FileText, kind: 'list' },
  { slug: 'global-expiry-alerts', title: 'Notification & Alert System', description: 'Track document, vehicle and equipment expiry dates.', group: 'ADD-ON FEATURES', icon: Bell, kind: 'list' },
  { slug: 'safety-alerts', title: 'Safety Alerts', description: 'View safety alerts for your workforce.', group: 'COMMUNICATIONS', icon: ShieldAlert, kind: 'list' },
  { slug: 'daily-dm', title: 'Daily Management Safety', description: 'Daily safety management workspace.', group: 'SAFETY MANAGEMENT', icon: CalendarDays, kind: 'list' },
  { slug: 'settings', title: 'Company Settings', description: 'Review settings for your company workspace.', group: 'MORE', icon: Settings, kind: 'settings', fields: ['Company name (read only)', 'About us', 'Services', 'Address', 'Email address'] },
  { slug: 'profile', title: 'Admin Profile', description: 'Review your company administrator profile.', group: 'MORE', icon: UserRound, kind: 'settings', fields: ['Full name', 'Photo URL (HTTPS)', 'Mobile number', 'Current password', 'New password', 'Confirm new password'] },
  // Existing company-console routes remain available for navigation and bookmarks.
  { slug: 'company-profile', title: 'Company Profile', description: 'Review your company information and contact details.', group: 'MORE', icon: Building2, kind: 'settings', fields: ['Company name', 'About us', 'Services', 'Address', 'Email address', 'Mobile number'] },
  { slug: 'injury-free-days', title: 'Injury Free Days', description: 'Set the injury-free counter start date for each site.', group: 'MORE', icon: CalendarDays, kind: 'settings' },
  { slug: 'life-saving-rules', title: 'LSR (Life Saving Rules)', description: 'Review life saving rules.', group: 'MORE', icon: ShieldCheck, kind: 'list' },
  { slug: 'reports', hidden: true, title: 'Safety Reports', description: 'Review safety reports from your locations.', group: 'MORE', icon: ClipboardList, kind: 'list', action: 'Export reports', columns: ['Reference', 'Type', 'Location', 'Date', 'Status'] },
];
export const companyGroups = [...new Set(companyPages.map((page) => page.group))];
const GROUP_ORDER = [
  'WORKSPACE',
  'INSIGHTS',
  'EMPLOYEE MANAGEMENT',
  'SAFETY MANAGEMENT',
  'TRAINING MANAGEMENT',
  'DOCUMENT VAULT / LIBRARY',
  'REWARD & RECOGNITION',
  'COMMUNICATIONS',
  'ADD-ON FEATURES',
  'DAILY DM',
  'MORE'
];
export const orderedCompanyGroups = [...new Set(companyGroups)].sort((a, b) => {
  const ai = GROUP_ORDER.indexOf(a);
  const bi = GROUP_ORDER.indexOf(b);
  return (ai < 0 ? GROUP_ORDER.length : ai) - (bi < 0 ? GROUP_ORDER.length : bi);
});
export const getCompanyPage = (slug: string) => companyPages.find((page) => page.slug === slug);
