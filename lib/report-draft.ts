/**
 * Report draft storage.
 *
 * A worker filling a hazard form on a phone can lose the tab to a call, a low-memory kill or
 * a mistaken back gesture. Saving the form as the worker types means the text is still there
 * when they come back.
 *
 * Design rules, in order of importance:
 *
 * 1. **Drafts are per tenant and per report type.** A draft written while reporting at one
 *    location must never appear at another, and a Hazard draft must not leak into a Near Miss
 *    form.
 * 2. **Drafts are local only.** Nothing here is ever sent to a server; the queue in
 *    `offline-report-queue` is still the only path a *submitted* report takes.
 * 3. **A photo is not stored in the draft.** A 12 MB image in localStorage would blow the
 *    quota and silently break saving for every field. The file name is kept so the form can
 *    tell the worker to re-attach it.
 * 4. **Drafts expire.** A week-old draft is more confusing than helpful; it is dropped on
 *    read and the worker starts clean.
 * 5. **Every failure is non-fatal.** Private mode, a full quota or a disabled storage API
 *    must never stop the worker from typing or submitting.
 */

export type ReportDraft = {
  /** Storage format version, so an old shape can be discarded instead of crashing. */
  version: number;
  /** ISO timestamp of the last write. */
  savedAt: string;
  type: string;
  category: string | null;
  employeeQuery: string;
  employeeNo: string | null;
  location: string;
  department: string;
  incidentAt: string;
  description: string;
  immediateAction: string;
  severity: number | null;
  anonymous: boolean;
  /** Name of the attached photo when one was chosen; the file itself is never stored. */
  photoName: string | null;
};

export const DRAFT_VERSION = 1;
/** Drafts older than this are discarded rather than silently restored. */
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

/** One key per tenant and report type, so drafts can never cross a boundary. */
export function draftStorageKey(tenantId: string, type: string): string {
  return `safex-report-draft:${encodeURIComponent(tenantId)}:${encodeURIComponent(type)}`;
}

/** True when the draft still has something worth restoring. */
export function draftHasContent(draft: Partial<ReportDraft> | null | undefined): boolean {
  if (!draft) return false;
  return Boolean(
    draft.description?.trim()
    || draft.immediateAction?.trim()
    || draft.location?.trim()
    || draft.department?.trim()
    || draft.category
    || draft.employeeNo
    || draft.severity
  );
}

/**
 * Drop a draft that is too old or written by a different schema. Returns the draft when it is
 * still usable, otherwise null — the caller never has to branch on version or age itself.
 */
export function usableDraft(
  draft: ReportDraft | null | undefined,
  now: number = Date.now()
): ReportDraft | null {
  if (!draft) return null;
  if (draft.version !== DRAFT_VERSION) return null;
  const savedAt = new Date(draft.savedAt).getTime();
  if (Number.isNaN(savedAt)) return null;
  if (now - savedAt > DRAFT_MAX_AGE_MS) return null;
  return draftHasContent(draft) ? draft : null;
}

/** Storage is unavailable in private mode or a locked-down webview; treat it as "no draft". */
function storage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function readDraft(tenantId: string, type: string, now: number = Date.now()): ReportDraft | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(draftStorageKey(tenantId, type));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ReportDraft;
    const draft = usableDraft(parsed, now);
    if (!draft) store.removeItem(draftStorageKey(tenantId, type));
    return draft;
  } catch {
    return null;
  }
}

/**
 * Persist the current form. Returns false when nothing was stored, so the caller can show
 * "draft not saved" instead of promising something that did not happen.
 */
export function writeDraft(tenantId: string, type: string, draft: Omit<ReportDraft, 'version' | 'savedAt' | 'type'>): boolean {
  const store = storage();
  if (!store) return false;
  const payload: ReportDraft = {
    ...draft,
    version: DRAFT_VERSION,
    type,
    savedAt: new Date().toISOString()
  };
  if (!draftHasContent(payload)) { clearDraft(tenantId, type); return false; }
  try {
    store.setItem(draftStorageKey(tenantId, type), JSON.stringify(payload));
    return true;
  } catch {
    // Quota exceeded or storage disabled mid-session: the form still works, it just is not
    // remembered. Never throw into a keyboard handler.
    return false;
  }
}

export function clearDraft(tenantId: string, type: string): void {
  const store = storage();
  if (!store) return;
  try { store.removeItem(draftStorageKey(tenantId, type)); } catch { /* nothing to clean up */ }
}
