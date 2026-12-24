export type CompanyListFilterRow = { name: string; slug: string; code: string | null; active: boolean; plan: string };
export function filterCompanies<T extends CompanyListFilterRow>(rows: T[], query: string, status: string, plan: string): T[] {
  const q = query.trim().toLowerCase();
  return rows.filter(row => (!q || [row.name, row.slug, row.code ?? ''].some(v => v.toLowerCase().includes(q)))
    && (status === 'all' || (status === 'active' ? row.active : !row.active))
    && (plan === 'all' || row.plan === plan));
}
