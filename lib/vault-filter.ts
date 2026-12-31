import type { VaultCategoryId, VaultDocument } from './vault-fields';

/** True when the document belongs to the selected department, or has no department (site-wide). */
function matchesDepartment(recordDepartment: string | null | undefined, selection: string | null): boolean {
  if (!selection) return true;
  const value = (recordDepartment ?? '').trim();
  if (!value) return true;
  return value.localeCompare(selection, undefined, { sensitivity: 'accent' }) === 0;
}

export type VaultFilterOptions = {
  /** '' = all locations; company-wide rows (siteId null) stay visible for every location. */
  locationId?: string;
  /** null = all departments; rows with no department stay visible. */
  department?: string | null;
  /** '' = no SOP link filter (only applied on the Risk Assessments shelf). */
  sopId?: string;
  /** Compliance document type; '' = all document types. */
  documentType?: string;
};

/**
 * Whether a risk assessment belongs to the chosen SOP / SWP.
 *
 * Documents carry no explicit SOP foreign key, so an explicit reference to the SOP code or
 * title in the assessment wins; otherwise the SOP's own location + department scope is used.
 */
export function matchesSop(document: VaultDocument, sop: VaultDocument | undefined): boolean {
  if (!sop) return true;
  const haystack = [document.title, document.summary, document.documentCode, document.section]
    .filter(Boolean).join(' ').toLowerCase();
  const tokens = [sop.documentCode, sop.title].filter(Boolean).map((value) => value!.toLowerCase());
  if (tokens.some((token) => token.length >= 3 && haystack.includes(token))) return true;
  const sameSite = !sop.siteId || !document.siteId || sop.siteId === document.siteId;
  const sameDepartment = !sop.department || !document.department
    || matchesDepartment(document.department, sop.department);
  return sameSite && sameDepartment;
}

/** Filter one vault shelf by location, department and (for risk assessments) SOP. */
export function filterVaultShelf(
  documents: readonly VaultDocument[],
  categoryId: VaultCategoryId,
  options: VaultFilterOptions = {}
): VaultDocument[] {
  const locationId = options.locationId ?? '';
  const department = options.department ?? null;
  const sopId = options.sopId ?? '';
  const documentType = options.documentType ?? '';
  const sop = categoryId === 'risk-assessments' && sopId
    ? documents.find((document) => document.id === sopId && document.category === 'sop-swp')
    : undefined;
  return documents.filter((document) => {
    if (document.category !== categoryId) return false;
    if (locationId && document.siteId && document.siteId !== locationId) return false;
    if (!matchesDepartment(document.department, department)) return false;
    if (sopId && !matchesSop(document, sop)) return false;
    if (documentType && document.documentType !== documentType) return false;
    return true;
  });
}

/** Published SOP / SWP documents available for the Risk Assessments "By SOP" drop-down. */
export function sopOptionsFor(
  documents: readonly VaultDocument[],
  locationId = ''
): VaultDocument[] {
  return documents.filter((document) => document.category === 'sop-swp'
    && (!locationId || !document.siteId || document.siteId === locationId));
}
