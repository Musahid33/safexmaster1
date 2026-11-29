/**
 * ============================ DEMO FIXTURE (TEMPORARY) ============================
 * The app is currently frontend-only: no backend, no database. Everything below is sample
 * data for ONE demo location — West Bokaro (WBD) — so every form and screen can be opened
 * and reviewed on a deployed URL without any configuration.
 *
 * When the database is connected back in: replace this file with a real tenant source,
 * remove the demo directory and the sample reports, and delete the demo ribbon in
 * app/page.tsx. Nothing in here is ever written to a database.
 * ================================================================================
 */
import type { HomeFeedItem } from './home-content';
import type { Employee, Site, SiteDepartment } from './types';
import type { RecognitionGalleryItem } from '@/app/components/RewardCarousel';
import type { LoggedReport } from '@/app/components/LoggedReports';
import type { VaultDocument } from '@/app/components/DocumentVault';
import type { SalarySlip } from './salary-slip';

export const DEMO_SITE_ID = 'demo-wbd';
/**
 * Departments published per site. Every site-scoped drop-down reads from here, so adding a
 * department in the data adds it to the filter everywhere at once.
 */
export const DEMO_DEPARTMENTS: SiteDepartment[] = [
  { id: 'dept-wbd-mining', siteId: DEMO_SITE_ID, name: 'Mining', code: 'MNG' },
  { id: 'dept-wbd-electrical', siteId: DEMO_SITE_ID, name: 'Electrical', code: 'ELE' },
  { id: 'dept-wbd-maintenance', siteId: DEMO_SITE_ID, name: 'Maintenance', code: 'MNT' },
  { id: 'dept-wbd-dispatch', siteId: DEMO_SITE_ID, name: 'Dispatch', code: 'DSP' },
  { id: 'dept-wbd-operations', siteId: DEMO_SITE_ID, name: 'Operations', code: 'OPS' },
  { id: 'dept-wbd-logistics', siteId: DEMO_SITE_ID, name: 'Logistics', code: 'LOG' }
];

export const DEMO_SITES: Site[] = [
  {
    id: DEMO_SITE_ID,
    name: 'West Bokaro (WBD)',
    code: 'WBD',
    region: 'Jharkhand',
    sosNumber: '+91 99999 00003',
    stats: { daysWithoutInjury: 12, nearMissCount: 4, safetyObservationCount: 7, trainingCount: 35 },
    departments: DEMO_DEPARTMENTS,
    lifeSavingRules: [
      { title: 'Work at height', text: 'Harness aur lifeline ke bina 1.8 m se upar kaam mat karo.', scope: 'site' },
      { title: 'Working near water bodies', text: 'Life jacket ke bina tailing dam ke paas kaam nahi.', scope: 'site' },
      { title: 'Energy isolation', text: 'Machine par kaam se pehle lockout-tagout lagao.', scope: 'site' },
      { title: 'Heavy equipment isolation', text: 'Shovel/dumper ki maintenance se pehle isolation lagao, keys apne paas rakho.', scope: 'department', department: 'Maintenance' },
      { title: 'Dumper blind spot', text: 'Reversing se pehle spotter ka signal lo, blind spot me kabhi na chalo.', scope: 'department', department: 'Mining' },
      { title: 'Live panel work', text: 'Live panel par kaam sirf permit aur PPE ke saath, akela kabhi nahi.', scope: 'department', department: 'Electrical' },
      { title: 'Loading zone speed', text: 'Loading zone me 10 km/h se zyada nahi.', scope: 'department', department: 'Dispatch' }
    ]
  }
];

/**
 * Demo reporter records so the report form's employee lookup and the passport search can be
 * exercised without a server. Employee IDs are obvious placeholders (DEMO-…).
 */
export const DEMO_EMPLOYEES: Employee[] = [
  { id: 'demo-emp-1', empNo: 'DEMO-3001', name: 'Vikash Mahto', designation: 'Dumper Operator', siteId: DEMO_SITE_ID, department: 'Mining', skillGrade: 'A', active: true },
  { id: 'demo-emp-2', empNo: 'DEMO-3002', name: 'Anita Soren', designation: 'Technician', siteId: DEMO_SITE_ID, department: 'Electrical', skillGrade: 'C', active: true },
  { id: 'demo-emp-3', empNo: 'DEMO-3003', name: 'Ramesh Kumar', designation: 'Welder', siteId: DEMO_SITE_ID, department: 'Maintenance', skillGrade: 'B', active: true },
  { id: 'demo-emp-4', empNo: 'DEMO-3004', name: 'Sunita Devi', designation: 'Fitter', siteId: DEMO_SITE_ID, department: 'Maintenance', skillGrade: 'A', active: true },
  { id: 'demo-emp-5', empNo: 'DEMO-3005', name: 'Ajay Singh', designation: 'Crane Operator', siteId: DEMO_SITE_ID, department: 'Dispatch', skillGrade: 'A', active: true },
  { id: 'demo-emp-6', empNo: 'DEMO-3006', name: 'Pooja Kumari', designation: 'Safety Steward', siteId: DEMO_SITE_ID, department: 'Operations', skillGrade: 'B', active: true }
];

/**
 * In-memory directory mirroring the real directory contract (debounced search plus exact
 * Employee ID match), so the UI paths stay the same when a server directory is added back.
 */
export function demoDirectory(records: readonly Employee[] = DEMO_EMPLOYEES) {
  const bySite = (siteId: string) => records.filter((employee) => !siteId || employee.siteId === siteId);
  const like = (siteId: string, query: string) => {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    return bySite(siteId).filter((employee) =>
      employee.name.toLowerCase().includes(needle) || employee.empNo.toLowerCase().includes(needle)
    );
  };
  return {
    mode: 'master' as const,
    minQueryLength: 2,
    async search(siteId: string, query: string) { return like(siteId, query); },
    async findByEmployeeNo(siteId: string, employeeNo: string) {
      const needle = employeeNo.trim().toLowerCase();
      return bySite(siteId).find((employee) => employee.empNo.toLowerCase() === needle) ?? null;
    }
  };
}

export const DEMO_FEED: HomeFeedItem[] = [
  {
    id: 'demo-ev-1', type: 'Event', siteId: DEMO_SITE_ID,
    title: 'Tailing Dam Emergency Drill', date: '2026-11-28T09:30:00',
    summary: 'Dam breach siren aur evacuation route drill.',
    details: 'West Bokaro ke sabhi shift workers ke liye. Assembly point: Gate 2.',
    location: 'Tailing Dam Gate', department: null
  },
  {
    id: 'demo-ev-2', type: 'Event', siteId: DEMO_SITE_ID,
    title: 'Dumper Safety Toolbox Talk', date: '2026-12-02T08:00:00',
    summary: 'Blind spot aur reversing procedure par session.',
    details: 'Sabhi dumper operators aur spotters ke liye.',
    location: 'Dumper Workshop', department: 'Mining'
  },
  {
    id: 'demo-ci-1', type: 'Circular', siteId: DEMO_SITE_ID,
    title: 'Revised isolation procedure — WBD', date: '2026-11-15T10:00:00',
    summary: 'Dumper/shovel maintenance isolation checklist update.',
    details: 'Purana checklist 20 Nov se invalid hai. Naya checklist workshop notice board par hai.',
    department: 'Maintenance'
  },
  {
    id: 'demo-no-1', type: 'Notice', siteId: DEMO_SITE_ID,
    title: 'Notice: Hot work permit timing change', date: '2026-11-18T16:00:00',
    summary: 'Hot work permit ab 6 AM se 6 PM tak hi jari hoga.',
    details: 'Night shift me hot work ke liye alag approval chahiye.',
    department: 'Maintenance'
  }
];

/**
 * Sample vault rows, one shelf each, tagged with the department that owns them, so the
 * shelf's department drop-down and the "site-wide + my department" grouping can be reviewed.
 * None of these files exist — the shelf shows the register without a viewer.
 */
export const DEMO_DOCUMENTS: VaultDocument[] = [
  {
    id: 'demo-doc-1', category: 'sop-swp', title: 'Dumper operating SOP', summary: 'Pre-start checks, reversing and parking procedure.',
    documentCode: 'WBD-SOP-014', documentType: 'sop', revision: 'R3', department: 'Mining', section: 'Operation',
    effectiveDate: '2026-04-01', validUpto: '2027-03-31', publishedAt: '2026-04-02', fileUrl: null, fileName: null, mimeType: null, external: false
  },
  {
    id: 'demo-doc-2', category: 'sop-swp', title: 'Lockout-tagout (LOTO) procedure', summary: 'Isolation steps for electrical and mechanical work.',
    documentCode: 'WBD-SWP-009', documentType: 'swp', revision: 'R2', department: 'Electrical', section: 'Maintenance',
    effectiveDate: '2026-06-15', validUpto: '2027-06-14', publishedAt: '2026-06-16', fileUrl: null, fileName: null, mimeType: null, external: false
  },
  {
    id: 'demo-doc-3', category: 'sop-swp', title: 'Working at height procedure', summary: 'Harness, lifeline and anchor-point requirements.',
    documentCode: 'WBD-SWP-021', documentType: 'swp', revision: 'R1', department: null, section: 'Safety',
    effectiveDate: '2026-01-10', validUpto: '2027-01-09', publishedAt: '2026-01-11', fileUrl: null, fileName: null, mimeType: null, external: false
  },
  {
    id: 'demo-doc-4', category: 'risk-assessments', title: 'Dumper maintenance JHA', summary: 'Job hazard analysis for hydraulic hose replacement.',
    documentCode: 'WBD-JHA-031', documentType: 'risk_assessment', revision: 'R1', department: 'Maintenance', section: 'Workshop',
    effectiveDate: '2026-05-20', validUpto: '2026-12-31', publishedAt: '2026-05-21', fileUrl: null, fileName: null, mimeType: null, external: false
  },
  {
    id: 'demo-doc-5', category: 'risk-assessments', title: 'Manual material handling HIRA', summary: 'Lifting limits, trolley use and team-lift rules.',
    documentCode: 'WBD-HIRA-017', documentType: 'risk_assessment', revision: 'R2', department: 'Dispatch', section: 'Loading',
    effectiveDate: '2026-03-05', validUpto: '2026-11-30', publishedAt: '2026-03-06', fileUrl: null, fileName: null, mimeType: null, external: false
  },
  {
    id: 'demo-doc-6', category: 'legal-compliance', title: 'Statutory register — WBD', summary: 'Factories Act and Mines Act compliance register.',
    documentCode: 'WBD-LR-001', documentType: 'legal_register', revision: 'R4', department: null, section: 'Safety',
    effectiveDate: '2026-04-01', validUpto: '2027-03-31', publishedAt: '2026-04-03', fileUrl: null, fileName: null, mimeType: null, external: false
  },
  {
    id: 'demo-doc-7', category: 'policies-procedures', title: 'Site safety policy', summary: 'Management commitment, responsibilities and stop-work authority.',
    documentCode: 'WBD-POL-002', documentType: 'policy', revision: 'R2', department: null, section: 'Safety',
    effectiveDate: '2026-02-01', validUpto: '2027-01-31', publishedAt: '2026-02-02', fileUrl: null, fileName: null, mimeType: null, external: false
  }
];

export const DEMO_RECOGNITIONS: RecognitionGalleryItem[] = [
  { id: 'demo-rw-1', siteId: DEMO_SITE_ID, altText: 'Reward — West Bokaro', artworkIndex: 0, isPublished: true, employeeName: 'Anita Soren', designation: 'Technician', rewardFor: 'Reported 5 hazards in a month' },
  { id: 'demo-rw-2', siteId: DEMO_SITE_ID, altText: 'Reward — West Bokaro', artworkIndex: 1, isPublished: true, employeeName: 'Vikash Mahto', designation: 'Dumper Operator', rewardFor: 'Stopped a lift with a damaged sling' },
  { id: 'demo-rw-3', siteId: DEMO_SITE_ID, altText: 'Reward — West Bokaro', artworkIndex: 2, isPublished: true, employeeName: 'Pooja Kumari', designation: 'Safety Steward', rewardFor: 'Best safety observation of the month' }
];

/** Site-tagged sample reports so the View Reports location dropdown is reviewable. */
export const DEMO_REPORTS: LoggedReport[] = [
  {
    reference: 'HZ-3006', type: 'Hazard', siteId: DEMO_SITE_ID, siteName: 'West Bokaro (WBD)',
    category: 'Mechanical', area: 'Dumper Workshop', department: 'Mining', severity: 'Major',
    occurredAt: '2026-11-16T08:15:00', filedAt: '2026-11-16T08:40:00', status: 'In Progress',
    summary: 'Dumper hydraulic hose me leak',
    description: 'Dumper-07 ki hydraulic hose me leak tha; high pressure spray ka risk.',
    immediateAction: 'Machine isolated, hose replaced', reporterName: 'Vikash Mahto', hasPhoto: false, photoUrl: null
  },
  {
    reference: 'NM-3007', type: 'Near Miss', siteId: DEMO_SITE_ID, siteName: 'West Bokaro (WBD)',
    category: 'Physical', area: 'Tailing Dam', department: 'Mining', severity: 'High',
    occurredAt: '2026-11-14T13:20:00', filedAt: '2026-11-14T13:55:00', status: 'Open',
    summary: 'Slippery walkway near tailing dam',
    description: 'Mud ke karan walkway slippery ho gayi thi; worker slip hone se bacha.',
    immediateAction: 'Area barricaded, sand spread', reporterName: 'Anita Soren', hasPhoto: true, photoUrl: '/demo/photo-oil-spill.jpg'
  },
  {
    reference: 'SO-3008', type: 'Safety Observation', siteId: DEMO_SITE_ID, siteName: 'West Bokaro (WBD)',
    category: 'Electrical', area: 'Workshop Bay 2', department: 'Electrical', severity: 'Critical',
    occurredAt: '2026-11-11T09:40:00', filedAt: '2026-11-11T09:52:00', status: 'Closed',
    summary: 'Exposed live wire near walkway',
    description: 'Temporary panel ka cover khula tha; live wire exposed.',
    immediateAction: 'Power isolated, cover fixed', reporterName: 'Sunita Devi', hasPhoto: true, photoUrl: '/demo/photo-wire.jpg'
  },
  {
    reference: 'UC-3009', type: 'Unsafe Condition', siteId: DEMO_SITE_ID, siteName: 'West Bokaro (WBD)',
    category: 'Physical', area: 'Store Yard', department: 'Logistics', severity: 'Moderate',
    occurredAt: '2026-11-09T16:10:00', filedAt: '2026-11-09T16:30:00', status: 'Closed',
    summary: 'Scrap pieces scattered on walkway',
    description: 'Walkway blocked by scrap; trip hazard.',
    immediateAction: 'Area cleaned and marked', reporterName: 'Ajay Singh', hasPhoto: false, photoUrl: null
  },
  {
    reference: 'SO-3010', type: 'Safety Observation', siteId: DEMO_SITE_ID, siteName: 'West Bokaro (WBD)',
    category: 'Ergonomical', area: 'Loading Zone', department: 'Dispatch', severity: 'Minor',
    occurredAt: '2026-11-08T11:05:00', filedAt: '2026-11-08T11:22:00', status: 'Open',
    summary: 'Manual lifting without trolley',
    description: 'Workers 25 kg bags manually utha rahe the; trolley available nahi tha.',
    immediateAction: 'Trolley arranged for the shift', reporterName: 'Pooja Kumari', hasPhoto: false, photoUrl: null
  },
  /**
   * These two exist so the privacy rule is testable, not to fill the feed: Grievance and
   * Feedback must never appear in the shared "View Reports" list, even though they are stored
   * in the same device queue. If one of them ever shows up on that screen, the
   * `isSafetyFeedReport` guard has been broken.
   */
  {
    reference: 'GR-3011', type: 'Grievance', siteId: DEMO_SITE_ID, siteName: 'West Bokaro (WBD)',
    category: null, area: 'Administration Block', department: null, severity: null,
    occurredAt: '2026-11-12T10:00:00', filedAt: '2026-11-12T10:15:00', status: 'Open',
    summary: 'Canteen water quality complaint',
    description: 'Drinking water cooler ka filter change nahi hua.',
    immediateAction: null, reporterName: null, hasPhoto: false, photoUrl: null
  },
  {
    reference: 'FB-3012', type: 'Feedback', siteId: DEMO_SITE_ID, siteName: 'West Bokaro (WBD)',
    category: 'PPE Feedback', area: 'Workshop', department: 'Maintenance', severity: null,
    occurredAt: '2026-11-13T14:00:00', filedAt: '2026-11-13T14:20:00', status: 'Open',
    summary: 'Safety shoes size availability',
    description: 'Chhote size ke safety shoes stock me nahi hain.',
    immediateAction: null, reporterName: 'Ramesh Kumar', hasPhoto: false, photoUrl: null
  }
];

/**
 * Sample passport records, so the Employee Safety Passport is reviewable end to end.
 *
 * Until this existed the passport rendered every summary card as "—" and "Requires staff
 * access", which looked broken rather than empty. These are per-employee rows keyed by
 * employee number; the salary slip is the last entry and is behind the same PIN as the other
 * private cards.
 *
 * Salaries are built by `demoSlip` instead of being typed out: net pay is derived from the
 * lines, so a payslip can never print a total that does not match its own arithmetic.
 */

const PDF_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-30" -> "30 Nov 2026", the way a payslip prints a payment date. */
function paidOnLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${Number(day)} ${PDF_MONTHS[Number(month) - 1]} ${year}`;
}

/**
 * Statutory deductions are derived, not typed: PF is 12% of basic and ESI is 0.75% of gross,
 * so editing a salary head cannot leave a payslip whose deductions no longer add up.
 */
function demoDeductions(basic: number, gross: number, canteen: number) {
  return [
    { head: 'Provident Fund', amount: Math.round(basic * 0.12) },
    { head: 'ESI', amount: Math.round(gross * 0.0075) },
    { head: 'Professional Tax', amount: 200 },
    { head: 'Canteen', amount: canteen }
  ];
}

/**
 * One payslip row plus the structured slip behind it.
 *
 * `basic`/`hra` are fixed by the salary structure; only overtime and shift allowance move
 * month to month, which is how a real payslip behaves. The table detail is generated from
 * the same numbers, so the list and the PDF can never disagree.
 */
function demoSlip(month: string, isoDate: string, daysWorked: number, basic: number, hra: number, overtime: number, shift: number, canteen: number) {
  const earnings = [
    { head: 'Basic', amount: basic },
    { head: 'HRA', amount: hra },
    { head: 'Overtime', amount: overtime },
    { head: 'Shift allowance', amount: shift }
  ];
  const gross = earnings.reduce((total, line) => total + line.amount, 0);
  const deductionLines = demoDeductions(basic, gross, canteen);
  const netPay = gross - deductionLines.reduce((total, line) => total + line.amount, 0);
  return {
    date: month, isoDate, title: month,
    detail: `₹${new Intl.NumberFormat('en-IN').format(netPay)} · ${daysWorked} days`,
    status: 'Paid', tag: 'PDF',
    slip: { daysWorked, netPay, paidOn: paidOnLabel(isoDate), earnings, deductionLines }
  };
}

const DEMO_3001_SALARY = [
  demoSlip('November 2026', '2026-11-30', 26, 20000, 8000, 2250, 1600, 300),
  demoSlip('October 2026', '2026-10-31', 25, 20000, 8000, 1780, 1600, 300),
  demoSlip('September 2026', '2026-09-30', 26, 20000, 8000, 1900, 1600, 300),
  demoSlip('August 2026', '2026-08-31', 24, 20000, 8000, 1440, 1400, 300),
  demoSlip('July 2026', '2026-07-31', 23, 20000, 8000, 780, 1400, 300),
  demoSlip('June 2026', '2026-06-30', 25, 20000, 8000, 1120, 1400, 300)
];

/** A new joiner: only two slips, so the month list has to cope with fewer than six. */
const DEMO_3002_SALARY = [
  demoSlip('November 2026', '2026-11-30', 26, 24000, 9600, 900, 1700, 300),
  demoSlip('October 2026', '2026-10-31', 25, 24000, 9600, 600, 1700, 300)
];

export const DEMO_PASSPORT_HISTORY: Record<string, {
  nearMiss: { date: string; isoDate: string; title: string; detail: string; severity: string; status: string }[];
  hazard: { date: string; isoDate: string; title: string; detail: string; severity: string; status: string }[];
  training: { date: string; isoDate: string; title: string; detail: string; status: string }[];
  rewards: { date: string; isoDate: string; title: string; detail: string; status: string }[];
  /** `slip` is the structured payslip the PDF is rendered from; the row text is the table view. */
  salarySlip: { date: string; isoDate: string; title: string; detail: string; status: string; tag?: string; slip?: SalarySlip }[];
}> = {
  'DEMO-3001': {
    nearMiss: [
      { date: '14 Nov 2026', isoDate: '2026-11-14', title: 'Slippery walkway', detail: 'Tailing Dam walkway — mud after rain', severity: 'High', status: 'Open' }
    ],
    hazard: [
      { date: '16 Nov 2026', isoDate: '2026-11-16', title: 'Hydraulic hose leak', detail: 'Dumper-07, high-pressure spray risk', severity: 'Major', status: 'In Progress' },
      { date: '02 Oct 2026', isoDate: '2026-10-02', title: 'Missing machine guard', detail: 'Conveyor pulley guard removed', severity: 'Moderate', status: 'Closed' }
    ],
    training: [
      { date: '02 Nov 2026', isoDate: '2026-11-02', title: 'Work at height refresher', detail: 'Full day · Harness practical', status: 'Completed' },
      { date: '18 Sep 2026', isoDate: '2026-09-18', title: 'Dumper reversing procedure', detail: 'Half day · Blind spot drill', status: 'Completed' }
    ],
    rewards: [
      { date: '30 Oct 2026', isoDate: '2026-10-30', title: 'Safety Champion of the Month', detail: 'Reported 5 hazards in October', status: 'Earned' }
    ],
    salarySlip: DEMO_3001_SALARY
  },
  'DEMO-3002': {
    nearMiss: [],
    hazard: [
      { date: '11 Nov 2026', isoDate: '2026-11-11', title: 'Exposed live wire', detail: 'Workshop Bay 2 — temporary panel', severity: 'Critical', status: 'Closed' }
    ],
    training: [
      { date: '20 Oct 2026', isoDate: '2026-10-20', title: 'LOTO authorised person', detail: 'Two day certification', status: 'Completed' }
    ],
    rewards: [
      { date: '30 Oct 2026', isoDate: '2026-10-30', title: 'Recognition — quick isolation', detail: 'Isolated a live panel before contact', status: 'Earned' }
    ],
    salarySlip: DEMO_3002_SALARY
  }
};
