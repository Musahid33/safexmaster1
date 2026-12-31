import 'server-only';
import { privilegedClient } from './supabase-auth';

/** Observation family matches the worker app's observation report types. */
const OBSERVATION_TYPES = ['Safety Observation', 'Unsafe Condition', 'Unsafe Act'];
const RECENT_LIMIT = 10;
const SUMMARY_MONTHS = 6;

export type DashLocation = { id: string; name: string };
export type DashRecent = { id: string; type: string; status: string; locationName: string; description: string; createdAt: string };
export type MonthSummary = { key: string; label: string; nearMiss: number; hazard: number; observation: number; trainings: number; rewards: number };
export type LocationSummary = { id: string; name: string; months: MonthSummary[] };
export type DashboardData = {
  locations: DashLocation[];
  stats: { employees: number; openHazards: number; openNearMisses: number; openObservations: number };
  recent: DashRecent[];
  summary: LocationSummary[];
};

function monthWindow(): { key: string; label: string }[] {
  const now = new Date();
  const months: { key: string; label: string }[] = [];
  for (let i = SUMMARY_MONTHS - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push({
      key: d.toISOString().slice(0, 7),
      label: new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d)
    });
  }
  return months;
}

/**
 * Loads the company admin dashboard. Returns null when the database is not
 * reachable/configured so the UI can show its "not connected" state — never fake data.
 */
export async function loadDashboard(companyId: string | null, locationId: string | null): Promise<DashboardData | null> {
  if (!companyId) return null;
  let db: ReturnType<typeof privilegedClient>;
  try { db = privilegedClient(); } catch { return null; }
  try {
    const { data: locationRows, error: locationError } = await db
      .from('locations').select('id, name').eq('company_id', companyId).eq('active', true).order('name');
    if (locationError) return null;
    const locations: DashLocation[] = (locationRows ?? []).map((row: { id: string; name: string }) => ({ id: row.id, name: row.name }));
    const locationName = new Map(locations.map((l) => [l.id, l.name]));
    const validLocationId = locationId && locations.some((l) => l.id === locationId) ? locationId : null;

    let employeeQuery = db.from('users').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('active', true);
    if (validLocationId) employeeQuery = employeeQuery.eq('location_id', validLocationId);
    const { count: employees, error: employeeError } = await employeeQuery;
    if (employeeError) return null;

    const openCount = async (types: string[]) => {
      let query = db.from('reports').select('id', { count: 'exact', head: true }).eq('company_id', companyId).eq('status', 'open').in('type', types);
      if (validLocationId) query = query.eq('location_id', validLocationId);
      const { count, error } = await query;
      if (error) throw error;
      return count ?? 0;
    };
    const [openHazards, openNearMisses, openObservations] = await Promise.all([
      openCount(['Hazard']), openCount(['Near Miss']), openCount(OBSERVATION_TYPES)
    ]);

    let recentQuery = db.from('reports').select('id, type, status, description, location_id, created_at')
      .eq('company_id', companyId).order('created_at', { ascending: false }).limit(RECENT_LIMIT);
    if (validLocationId) recentQuery = recentQuery.eq('location_id', validLocationId);
    const { data: recentRows, error: recentError } = await recentQuery;
    if (recentError) return null;
    const recent: DashRecent[] = (recentRows ?? []).map((row: { id: string; type: string; status: string; description: string | null; location_id: string; created_at: string }) => ({
      id: row.id,
      type: row.type,
      status: row.status,
      description: (row.description ?? '').trim(),
      locationName: locationName.get(row.location_id) ?? '—',
      createdAt: row.created_at
    }));

    // Month-wise per-location summary over the last SUMMARY_MONTHS months.
    const months = monthWindow();
    const sinceIso = `${months[0].key}-01T00:00:00.000Z`;
    const [reportRows, trainingRows, rewardRows] = await Promise.all([
      db.from('reports').select('type, location_id, created_at').eq('company_id', companyId).gte('created_at', sinceIso),
      db.from('training').select('location_id, created_at').eq('company_id', companyId).eq('status', 'published').gte('created_at', sinceIso),
      db.from('rewards').select('location_id, created_at').eq('company_id', companyId).gte('created_at', sinceIso)
    ]);
    if (reportRows.error || trainingRows.error || rewardRows.error) return null;

    const emptyBucket = () => ({ nearMiss: 0, hazard: 0, observation: 0, trainings: 0, rewards: 0 });
    const buckets = new Map<string, Map<string, ReturnType<typeof emptyBucket>>>();
    const bucketFor = (locId: string, monthKey: string) => {
      if (!buckets.has(locId)) buckets.set(locId, new Map());
      const byMonth = buckets.get(locId)!;
      if (!byMonth.has(monthKey)) byMonth.set(monthKey, emptyBucket());
      return byMonth.get(monthKey)!;
    };
    for (const row of reportRows.data ?? []) {
      const bucket = bucketFor(row.location_id, String(row.created_at).slice(0, 7));
      if (row.type === 'Near Miss') bucket.nearMiss += 1;
      else if (row.type === 'Hazard') bucket.hazard += 1;
      else if (OBSERVATION_TYPES.includes(row.type)) bucket.observation += 1;
    }
    for (const row of trainingRows.data ?? []) bucketFor(row.location_id, String(row.created_at).slice(0, 7)).trainings += 1;
    for (const row of rewardRows.data ?? []) bucketFor(row.location_id, String(row.created_at).slice(0, 7)).rewards += 1;

    const shown = validLocationId ? locations.filter((l) => l.id === validLocationId) : locations;
    const summary: LocationSummary[] = shown.map((location) => ({
      id: location.id,
      name: location.name,
      months: months.map((month) => ({ ...month, ...(buckets.get(location.id)?.get(month.key) ?? emptyBucket()) }))
    }));

    return {
      locations,
      stats: { employees: employees ?? 0, openHazards, openNearMisses, openObservations },
      recent,
      summary
    };
  } catch { return null; }
}
