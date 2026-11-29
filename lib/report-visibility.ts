import type { ReportType } from './types';

/**
 * Which reports may appear in the shared "View Reports" feed.
 *
 * View Reports is a site-safety feed: it shows near misses, hazards, observations and
 * unsafe-condition/act reports so workers learn from each other. It deliberately does **not**
 * show Grievance, Speak Up, Suggestion or Feedback — those are personal or sensitive channels
 * written to HR/management, not safety observations, and putting them in a list every worker
 * can open would break the promise made on the form ("Anonymous option available").
 *
 * This is a display rule here; the server must enforce the same split when the data layer
 * returns, so a URL cannot be used to read a grievance through the reports endpoint.
 */
export const SAFETY_FEED_TYPES: readonly ReportType[] = [
  'Near Miss',
  'Hazard',
  'Safety Observation',
  'Unsafe Condition',
  'Unsafe Act'
];

/** Personal / sensitive channels. Never rendered in the shared report list. */
export const PRIVATE_REPORT_TYPES: readonly ReportType[] = [
  'Grievance',
  'Speak Up',
  'Suggestion',
  'Feedback'
];

/** True when a report belongs in the shared safety feed. */
export function isSafetyFeedReport(type: ReportType): boolean {
  return SAFETY_FEED_TYPES.includes(type);
}
