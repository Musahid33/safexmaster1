'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortalReportFeed } from '@/lib/portal-client';
import { FEED_PAGE_SIZE, parseReportFeed, type LoggedReport, type ReportFeed } from '@/lib/report-feed';
import { ClipboardList, Filter, ImagePlus, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { safeResourceUrl } from '@/lib/safe-url';
import type { ReportStatus, ReportType, Site } from '@/lib/types';
import { useI18n } from './I18nProvider';
import DepartmentFilter from './DepartmentFilter';
import { matchesDepartment } from '@/lib/department-filter';
import { isSafetyFeedReport } from '@/lib/report-visibility';
import { siteShortName } from '@/lib/site-selection';
import { severityText } from './ReportWorkflow';
import './logged-reports.css';

/**
 * "Logged reports" — every report the selected site has stored in the database.
 *
 * No Employee ID and no mobile number: the list loads by itself, newest first, and a refresh
 * button re-reads it. Tapping a report opens it in a modal with the full stored record and,
 * when one was attached, the photo (served as a short-lived signed URL).
 *
 * What the payload deliberately does not contain: employee number, mobile number, address —
 * anything that would turn a public feed into a contact list. The reporter's name is shown,
 * because a site feed with no name on it is not actionable.
 */

export type { LoggedReport };

type Feed = ReportFeed;

const PAGE_SIZE = FEED_PAGE_SIZE;
const REPORTS_UNAVAILABLE = 'Reports could not be loaded. Check the connection and try again.';
const TYPE_FILTERS: Array<'All' | ReportType> = [
  'All', 'Near Miss', 'Hazard', 'Unsafe Condition', 'Unsafe Act', 'Safety Observation'
];

const STATUS_CLASS: Record<ReportStatus, string> = {
  Open: 'is-open',
  'In Progress': 'is-progress',
  Closed: 'is-closed'
};

/** The reference is an Incident ID for incident-type reports, an Observation ID otherwise. */
function referenceLabel(type: ReportType): string {
  return type === 'Safety Observation' || type === 'Unsafe Condition' || type === 'Unsafe Act'
    ? 'Observation ID' : 'Incident ID';
}

function formatDay(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}

export default function LoggedReports({ sites = [], selectedSiteId = '', demoReports, companySlug = null }: {
  sites?: Site[];
  selectedSiteId?: string;
  demoReports?: readonly LoggedReport[];
  /** The company this portal belongs to; its reports are read from the database. */
  companySlug?: string | null;
}) {
  const { T } = useI18n();
  const siteKey = sites.map((site) => site.id).join(',');
  /** Reads the company's feed; rows for a site this portal does not list are discarded. */
  const loadFeed = useMemo(() => {
    if (!companySlug || demoReports) return null;
    const siteIds = siteKey.split(',');
    return createPortalReportFeed(companySlug, (value) => parseReportFeed(value, siteIds));
  }, [companySlug, demoReports, siteKey]);
  const latestRequest = useRef(0);
  /**
   * '' means All locations. The feed opens on every location so nothing is hidden behind a
   * filter the worker has to discover, and the location drop-down narrows it on demand.
   */
  const [siteChoice, setSiteChoice] = useState('');
  const [feed, setFeed] = useState<Feed>({ reports: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | ReportType>('All');
  /** Department filter. null = all departments at the selected site. */
  const [department, setDepartment] = useState<string | null>(null);
  const [selected, setSelected] = useState<LoggedReport | null>(null);
  const [photoBroken, setPhotoBroken] = useState(false);

  useEffect(() => {
    // A department belongs to one site, so a site change clears the filter. Keeping it would
    // hide every report at the new site with no visible reason.
    setDepartment(null);
  }, [siteChoice, selectedSiteId]);

  /** Departments come from the site the list is currently showing. */
  const departments = useMemo(() => {
    const site = sites.find((item) => item.id === (siteChoice || selectedSiteId));
    return site?.departments ?? [];
  }, [sites, siteChoice, selectedSiteId]);

  const load = useCallback(async (offset = 0, _options: { quiet?: boolean } = {}) => {
    if (demoReports) {
      const filteredList = demoReports.filter((report) =>
        isSafetyFeedReport(report.type) && (!siteChoice || report.siteId === siteChoice)
      );
      const pageSlice = filteredList.slice(offset, offset + PAGE_SIZE);
      setFeed((current) => ({
        reports: offset > 0 ? [...current.reports, ...pageSlice] : pageSlice,
        total: filteredList.length
      }));
      setError('');
      return;
    }
    if (!loadFeed) {
      // No company behind this page (the plain UI preview): there is no database to read.
      setFeed({ reports: [], total: 0 });
      setError('Reports are not connected in the UI preview.');
      return;
    }
    // Only the newest request may write: a slow answer for a location the worker has already
    // left must not replace the list they are now looking at.
    const request = ++latestRequest.current;
    try {
      const page = await loadFeed(siteChoice, offset);
      if (request !== latestRequest.current) return;
      setFeed((current) => {
        if (offset === 0) return page;
        const seen = new Set(current.reports.map((report) => report.reference));
        return { reports: [...current.reports, ...page.reports.filter((report) => !seen.has(report.reference))], total: page.total };
      });
      setError('');
    } catch {
      if (request !== latestRequest.current) return;
      if (offset === 0) setFeed({ reports: [], total: 0 });
      setError(REPORTS_UNAVAILABLE);
    }
  }, [demoReports, loadFeed, siteChoice]);

  useEffect(() => {
    setLoading(true);
    void load(0).finally(() => setLoading(false));
  }, [load]);

  // A cached photo link is signed for ten minutes; if it has expired, say so instead of
  // showing a broken image.
  useEffect(() => {
    setPhotoBroken(false);
  }, [selected]);

  // Escape closes the modal, the same way the rest of the app's dialogs behave.
  useEffect(() => {
    if (!selected) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setSelected(null);
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected]);

  async function refresh() {
    if (loading || refreshing) return;
    setRefreshing(true);
    try {
      await load(0);
    } finally {
      setRefreshing(false);
    }
  }

  async function loadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    await load(feed.reports.length);
    setLoadingMore(false);
  }

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return feed.reports.filter((report) => {
      // Grievance, Speak Up, Suggestion and Feedback never reach this shared feed.
      if (!isSafetyFeedReport(report.type)) return false;
      if (typeFilter !== 'All' && report.type !== typeFilter) return false;
      if (!matchesDepartment(report.department, department)) return false;
      if (!needle) return true;
      return [report.reference, report.type, report.summary, report.description, report.area,
        report.department, report.siteName ?? '', report.reporterName ?? '']
        .join(' ')
        .toLowerCase()
        .includes(needle);
    });
  }, [feed.reports, typeFilter, query, department]);

  const counts = useMemo(() => ({
    open: visible.filter((report) => report.status === 'Open').length,
    progress: visible.filter((report) => report.status === 'In Progress').length,
    closed: visible.filter((report) => report.status === 'Closed').length
  }), [visible]);
  const selectedPhotoUrl = safeResourceUrl(selected?.photoUrl);

  return <section className="mlr-card">
    <div className="mlr-head">
      <h2>{T('Logged reports')}</h2>
      <div className="mlr-head-tools">
        <select
          className="mlr-site-select"
          value={siteChoice}
          onChange={(event) => setSiteChoice(event.target.value)}
          aria-label={T('Filter reports by location')}
        >
          <option value="">{T('All locations')}</option>
          {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button className="mlr-ghost" type="button" onClick={() => void refresh()} disabled={loading || refreshing}>
          {loading || refreshing ? <Loader2 size={14} className="mlr-spin" /> : <RefreshCw size={14} />} {T('Refresh')}
        </button>
      </div>
    </div>

    <div className="mlr-toolbar">
      <div className="mlr-search">
        <Search size={16} aria-hidden="true" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={T('Search reference, area or text…')}
          aria-label={T('Search logged reports')}
          maxLength={80}
        />
      </div>
      <DepartmentFilter
        id="reports-department"
        departments={departments}
        value={department}
        onChange={setDepartment}
        className="mlr-department-filter"
      />
    </div>

    <div className="mlr-filters" role="group" aria-label={T('Filter by report type')}>
      <Filter size={14} aria-hidden="true" />
      {TYPE_FILTERS.map((type) => <button
        key={type}
        type="button"
        className={`mlr-filter${typeFilter === type ? ' is-active' : ''}`}
        aria-pressed={typeFilter === type}
        onClick={() => setTypeFilter(type)}
      >{type}</button>)}
    </div>

    {!loading && !error && <div className="mlr-counts">
      <span>{visible.length === feed.total ? `${feed.total} logged` : `${visible.length} of ${feed.total} logged`}</span>
      <span className="is-open">{counts.open} open</span>
      <span className="is-progress">{counts.progress} in progress</span>
      <span className="is-closed">{counts.closed} closed</span>
    </div>}

    {error && <div className="mlr-error" role="alert">
      <span>{T(error)}</span>
      <button className="mlr-ghost" type="button" onClick={() => void refresh()}>{T('Try again')}</button>
    </div>}

    {loading && <div className="mlr-loading"><Loader2 size={18} className="mlr-spin" /> {T('Loading reports…')}</div>}

    {!loading && !error && feed.reports.length === 0 && <div className="mlr-empty">
      <ClipboardList size={26} aria-hidden="true" />
      <b>{T('No reports logged yet')}</b>
      <span>{siteChoice
        ? T('No reports have been logged for {site} yet.', { site: sites.find((s) => s.id === siteChoice)?.name ?? T('this site') })
        : T('No reports have been logged across any location yet.')}</span>
    </div>}

    {!loading && !error && feed.reports.length > 0 && visible.length === 0 && <div className="mlr-empty">
      <Search size={24} aria-hidden="true" />
      <b>{T('No report matches this filter')}</b>
      <span>{T('Try another filter or report a safety concern.')}</span>
    </div>}

    {visible.length > 0 && <div className="mlr-table-wrap">
      <table className="mlr-table">
        <caption className="mlr-table-caption">{T('Grievance, Speak Up, Suggestion and Feedback reports are not shown here. They are handled privately by the safety team.')}</caption>
        <thead>
          <tr>
            <th scope="col">{T('Incident ID')}</th>
            <th scope="col">{T('Type')}</th>
            <th scope="col">{T('Location')}</th>
            <th scope="col">{T('Short description')}</th>
            <th scope="col">{T('Area')}</th>
            <th scope="col">{T('Reported by')}</th>
            <th scope="col">{T('Date')}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((report) => {
            const site = sites.find((item) => item.id === report.siteId);
            const shortName = site ? siteShortName(site) : (report.siteName ? siteShortName({ name: report.siteName }) : '—');
            return <tr key={report.reference} className="mlr-row">
              <td data-label={T('Incident ID')}>
                <button className="mlr-row-open" type="button" onClick={() => setSelected(report)} aria-label={T('Open report {ref}', { ref: report.reference })}>
                  <span className="mlr-report-ref">{report.reference}</span>
                  {report.hasPhoto && <ImagePlus size={12} className="mlr-photo-flag" aria-label={T('Photo attached')} />}
                </button>
              </td>
              <td data-label={T('Type')}>
                <span className="mlr-row-type">{report.type}</span>
                <span className={`mlr-report-type ${STATUS_CLASS[report.status]}`}><i aria-hidden="true" />{report.status}</span>
              </td>
              <td data-label={T('Location')} title={report.siteName ?? undefined}>
                <span className="mlr-row-site">{shortName || '—'}</span>
              </td>
              <td data-label={T('Short description')} className="mlr-cell-desc">
                <button className="mlr-row-desc" type="button" onClick={() => setSelected(report)}>
                  {report.summary}
                </button>
                {report.category && <span className="mlr-row-cat">{report.category}</span>}
              </td>
              <td data-label={T('Area')}>{report.area || '—'}</td>
              <td data-label={T('Reported by')}>{report.reporterName || '—'}</td>
              <td data-label={T('Date')}><time dateTime={report.filedAt}>{formatDay(report.filedAt)}</time></td>
            </tr>;
          })}
        </tbody>
      </table>
    </div>}

    {!loading && !error && feed.reports.length < feed.total && <button
      className="mlr-load-more"
      type="button"
      onClick={() => void loadMore()}
      disabled={loadingMore}
    >
      {loadingMore
        ? <><Loader2 size={15} className="mlr-spin" /> {T('Loading…')}</>
        : T('Load {count} more', { count: Math.min(PAGE_SIZE, feed.total - feed.reports.length) })}
    </button>}

    {selected && <div
      className="overlay mlr-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logged-report-title"
      onClick={(event) => { if (event.target === event.currentTarget) setSelected(null); }}
    >
      <div className="modal mlr-modal">
        <div className="mlr-modal-head">
          <div>
            <span className="mlr-report-ref mlr-modal-ref" id="logged-report-title">{selected.reference}</span>
            <span className={`mlr-report-type ${STATUS_CLASS[selected.status]}`}>
              <i aria-hidden="true" />{selected.status}
            </span>
          </div>
          <button className="mlr-modal-close" type="button" onClick={() => setSelected(null)} aria-label={T('Close report')}>
            <X size={18} />
          </button>
        </div>

        <p className="mlr-modal-summary">{selected.type}{selected.category ? ` · ${selected.category}` : ''} — {selected.summary}</p>

        <dl className="mlr-modal-grid">
          <div><dt>{referenceLabel(selected.type)}</dt><dd><b>{selected.reference}</b></dd></div>
          <div><dt>{T('Type')}</dt><dd>{selected.type}</dd></div>
          {selected.siteName && <div><dt>{T('Location')}</dt><dd>{selected.siteName}</dd></div>}
          <div><dt>{T('Category')}</dt><dd>{selected.category || T('Not stated')}</dd></div>
          <div><dt>{T('Area / location')}</dt><dd>{selected.area || T('Not stated')}</dd></div>
          <div><dt>{T('Department')}</dt><dd>{selected.department || T('Not stated')}</dd></div>
          <div><dt>{T('Severity')}</dt><dd>{selected.severity ? severityText(selected.severity as never) || selected.severity : T('Not stated')}</dd></div>
          <div><dt>{T('Incident date')}</dt><dd>{formatDay(selected.occurredAt)}</dd></div>
          <div><dt>{T('Filed on')}</dt><dd>{formatDay(selected.filedAt)}</dd></div>
          <div><dt>{T('Reported by')}</dt><dd>{selected.reporterName || T('Not recorded')}</dd></div>
        </dl>

        <div className="mlr-modal-section">
          <b>{T('Description')}</b>
          <p>{selected.description || selected.summary}</p>
        </div>

        {selected.immediateAction && <div className="mlr-modal-section">
          <b>{T('Immediate action')}</b>
          <p>{selected.immediateAction}</p>
        </div>}

        <div className="mlr-modal-section">
          <b>{T('Attachments')}</b>
          {selectedPhotoUrl && !photoBroken
            ? <a href={selectedPhotoUrl} target="_blank" rel="noreferrer noopener" className="mlr-modal-photo-link">
              <img
                src={selectedPhotoUrl}
                alt={`Photo attached to ${selected.reference}`}
                className="mlr-modal-photo"
                loading="lazy"
                onError={() => setPhotoBroken(true)}
              />
              <span className="mlr-modal-photo-hint">{T('Open full size')}</span>
            </a>
            : <p className="mlr-modal-nophoto">{selectedPhotoUrl || selected.hasPhoto
              ? T('Photo link expired. Tap Refresh to load it again.')
              : T('No attachment was added to this report.')}</p>}
        </div>
      </div>
    </div>}
  </section>;
}
