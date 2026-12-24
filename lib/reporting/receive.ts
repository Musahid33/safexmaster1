import type { ReportEnvelope } from '../report-pipeline';

/** These ports must be implemented using trusted server-side identity and tenant lookups. */
export type ReportAuthority = {
  /** Resolved by the server, never copied from the submitted envelope. */
  companyId: string;
  maySubmitToSite: (siteId: string) => Promise<boolean>;
  /** Must verify the caller is allowed to report as this employee, not only that the ID exists. */
  mayReportAsEmployee: (employeeId: string, siteId: string) => Promise<boolean>;
};
export type ReportRepository = {
  /**
   * Atomically persist report AND private attachment; unique (companyId, requestId).
   * Same request + same content may return duplicate, different content must conflict.
   * An acknowledged record must be durable before this promise resolves.
   */
  save: (report: AcceptedReport) => Promise<'created' | 'duplicate' | 'conflict'>;
};
export type AcceptedReport = ReportEnvelope & { companyId: string; visibility: 'safety' | 'private' };
export type ReportReceiveResult =
  | { accepted: true; requestId: string; tenantId: string }
  | { accepted: false; reason: 'invalid' | 'unauthorized' | 'conflict' | 'unavailable' };

const TYPES = ['Near Miss', 'Hazard', 'Safety Observation', 'Unsafe Condition', 'Unsafe Act', 'Feedback', 'Grievance', 'Speak Up', 'Suggestion'];
const PRIVATE = ['Feedback', 'Grievance', 'Speak Up', 'Suggestion'];
const HAZARDS = ['Physical', 'Chemical', 'Electrical', 'Mechanical', 'Fire', 'Ergonomical', 'Environment', 'Biological', 'Other'];
const ANONYMOUS = ['Feedback', 'Grievance', 'Speak Up'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (v: unknown, max: number, min = 0): v is string => typeof v === 'string' && v.trim().length >= min && v.length <= max;
const nullableText = (v: unknown, max: number) => v === null || text(v, max);

/**
 * Framework-independent intake stage. Nothing is exposed or connected by this module.
 * HTTP adapters must authenticate, limit request size/rate, and enforce tenant-scoped access
 * before constructing ReportAuthority. Do not expose errors or confidential content in logs.
 */
export async function receiveReport(input: unknown, authority: ReportAuthority, repository: ReportRepository): Promise<ReportReceiveResult> {
  if (!input || typeof input !== 'object') return { accepted: false, reason: 'invalid' };
  const envelope = input as Record<string, unknown>;
  const raw = envelope.report;
  if (!raw || typeof raw !== 'object') return { accepted: false, reason: 'invalid' };
  const r = raw as Record<string, unknown>;
  if (envelope.version !== 1 || typeof envelope.requestId !== 'string' || !UUID.test(envelope.requestId)
    || !text(envelope.tenantId, 100, 1) || !text(envelope.siteId, 100, 1)
    || !text(envelope.clientCreatedAt, 40, 1) || Number.isNaN(Date.parse(envelope.clientCreatedAt))
    || !text(r.type, 40, 1) || !TYPES.includes(r.type)
    || !nullableText(r.category, 120) || !text(r.area, 240) || !nullableText(r.department, 120)
    || !text(r.incidentAt, 40, 1) || Number.isNaN(Date.parse(r.incidentAt))
    || !text(r.description, 10000, 8) || !text(r.immediateAction, 5000)
    || !(r.severity === null || r.severity === 1 || r.severity === 2 || r.severity === 3 || r.severity === 4 || r.severity === 5 || r.severity === 'Low' || r.severity === 'Medium' || r.severity === 'High')
    || typeof r.anonymous !== 'boolean' || !(r.employeeId === null || text(r.employeeId, 100, 1))
    || !(envelope.attachment === null || (typeof Blob !== 'undefined' && envelope.attachment instanceof Blob && envelope.attachment.size <= 12 * 1024 * 1024))
    || (r.anonymous && (!ANONYMOUS.includes(r.type) || r.employeeId !== null))
    || (!r.anonymous && !r.employeeId)
    || (r.type === 'Near Miss' && (!text(r.area, 240, 1) || !text(r.department, 120, 1)))
    || (r.type === 'Hazard' && (!text(r.area, 240, 1) || typeof r.category !== 'string' || !HAZARDS.includes(r.category) || ![1, 2, 3, 4, 5].includes(r.severity as number) || !text(r.immediateAction, 5000, 1)))) return { accepted: false, reason: 'invalid' };
  if (!authority.companyId || authority.companyId !== envelope.tenantId) return { accepted: false, reason: 'unauthorized' };
  try {
    if (!await authority.maySubmitToSite(envelope.siteId)) return { accepted: false, reason: 'unauthorized' };
    if (!r.anonymous && !await authority.mayReportAsEmployee(r.employeeId as string, envelope.siteId)) return { accepted: false, reason: 'unauthorized' };
    // Explicitly construct the saved record: arbitrary extra input is never persisted.
    const accepted: AcceptedReport = {
      version: 1, requestId: envelope.requestId, tenantId: authority.companyId, companyId: authority.companyId,
      siteId: envelope.siteId, clientCreatedAt: envelope.clientCreatedAt,
      report: { type: r.type as ReportEnvelope['report']['type'], category: r.category as string | null, area: r.area, department: r.department as string | null,
        incidentAt: r.incidentAt, description: r.description, immediateAction: r.immediateAction,
        severity: r.severity as ReportEnvelope['report']['severity'], anonymous: r.anonymous, employeeId: r.employeeId as string | null },
      attachment: envelope.attachment as Blob | null, visibility: PRIVATE.includes(r.type) ? 'private' : 'safety'
    };
    const result = await repository.save(accepted);
    if (result === 'conflict') return { accepted: false, reason: 'conflict' };
    if (result !== 'created' && result !== 'duplicate') return { accepted: false, reason: 'unavailable' };
    return { accepted: true, requestId: envelope.requestId, tenantId: authority.companyId };
  } catch { return { accepted: false, reason: 'unavailable' }; }
}
