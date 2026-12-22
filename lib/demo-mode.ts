// lib/demo-mode.ts
export const IS_DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

export function DemoBanner() {
  if (!IS_DEMO_MODE) return null;
  return (
    <div className="owner-preview-note" role="alert">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
      <span>Demo Mode Active — Reports stay on this device. Real submission requires DB connection.</span>
    </div>
  );
}

export function useDemoGuard<T extends (...args: any[]) => any>(action: T) {
  return IS_DEMO_MODE ? undefined : action;
}

export function getDemoRedirect(path: string) {
  return IS_DEMO_MODE ? `/company-console-preview${path}` : path;
}