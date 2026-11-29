import type { SiteDepartment } from './types';

/**
 * Site-scoped department filter.
 *
 * Every location publishes its own department list, so the same drop-down can be rendered on
 * the Life Saving Rules modal, a vault shelf, the report list and the site feed. A record with
 * no department is treated as site-wide (it is not hidden by a department filter) — otherwise
 * a company-wide circular would disappear the moment a worker picks their own department.
 *
 * `null` means "all departments" and never filters anything out.
 */

/** The one value used by the UI for "no department filter". */
export const ALL_DEPARTMENTS = null;

/** Departments for one site, in the order the tenant published them. */
export function departmentsForSite(departments: readonly SiteDepartment[] | null | undefined, siteId: string | null | undefined): SiteDepartment[] {
  if (!departments || !siteId) return [];
  return departments.filter((department) => department.siteId === siteId);
}

/**
 * True when the record belongs to the selected department, or when the record carries no
 * department at all (site-wide content). A null/empty selection matches everything.
 */
export function matchesDepartment(recordDepartment: string | null | undefined, selection: string | null): boolean {
  if (!selection) return true;
  const value = (recordDepartment ?? '').trim();
  if (!value) return true;
  return value.localeCompare(selection, undefined, { sensitivity: 'accent' }) === 0;
}

/** Filter any site-scoped list by department. Records without a department stay visible. */
export function forSelectedDepartment<T extends { department?: string | null }>(
  items: readonly T[],
  selection: string | null
): T[] {
  if (!selection) return [...items];
  return items.filter((item) => matchesDepartment(item.department, selection));
}

/**
 * Group records by department for a sectioned view. Records with no department collect under
 * the site-wide bucket, which is rendered last so the worker's own department stays on top.
 */
export function groupByDepartment<T extends { department?: string | null }>(
  items: readonly T[]
): { department: string | null; items: T[] }[] {
  const groups = new Map<string, T[]>();
  const siteWide: T[] = [];
  const ordered: { department: string | null; items: T[] }[] = [];
  for (const item of items) {
    const key = (item.department ?? '').trim();
    if (!key) { siteWide.push(item); continue; }
    const bucket = groups.get(key);
    if (bucket) bucket.push(item);
    else groups.set(key, [item]);
  }
  for (const [department, groupItems] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    ordered.push({ department, items: groupItems });
  }
  if (siteWide.length) ordered.push({ department: null, items: siteWide });
  return ordered;
}
