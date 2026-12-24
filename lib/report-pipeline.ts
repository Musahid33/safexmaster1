import type { QueuedReport, ReportSender } from './offline-report-queue';
import type { ReportType } from './types';

/** Transport-neutral contract. The tenant and site are claims, never authorization. */
export type ReportEnvelope = {
  version: 1;
  requestId: string;
  tenantId: string;
  siteId: string;
  clientCreatedAt: string;
  report: {
    type: ReportType;
    category: string | null;
    area: string;
    department: string | null;
    incidentAt: string;
    description: string;
    immediateAction: string;
    severity: number | 'Low' | 'Medium' | 'High' | null;
    anonymous: boolean;
    employeeId: string | null;
  };
  /** Kept separately from metadata. A future server must validate bytes and store privately. */
  attachment: Blob | null;
};

/** No endpoint is configured. A future transport must handle authentication and attachments. */
export type ReportTransport = (envelope: ReportEnvelope) => Promise<unknown>;

/** Only whitelisted fields cross the boundary; never serialize the employee directory object. */
export function toReportEnvelope(entry: QueuedReport): ReportEnvelope {
  const r = entry.report;
  return {
    version: 1, requestId: entry.id, tenantId: entry.tenantId, siteId: entry.siteId,
    clientCreatedAt: entry.createdAt,
    report: {
      type: r.type, category: r.category, area: r.area, department: r.department,
      incidentAt: r.incidentAt, description: r.description, immediateAction: r.immediateAction,
      severity: r.severity, anonymous: r.anonymous,
      employeeId: r.anonymous ? null : (r.employee?.id ?? null)
    },
    attachment: r.photo ?? null
  };
}

/** Queue deletion is permitted only on an explicit, matching durable acknowledgement. */
export function createReportSender(transport: ReportTransport): ReportSender {
  return async (entry) => {
    const response = await transport(toReportEnvelope(entry));
    if (!response || typeof response !== 'object') return false;
    const ack = response as Record<string, unknown>;
    return ack.accepted === true && ack.requestId === entry.id && ack.tenantId === entry.tenantId;
  };
}
