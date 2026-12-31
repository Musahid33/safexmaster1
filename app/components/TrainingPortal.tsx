'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { BookOpen, CheckCircle2, ChevronRight, ExternalLink, FileText, Info, LockKeyhole, PlayCircle, X } from 'lucide-react';
import { splitTrainingCatalog, trainingPreview, type TrainingCatalog, type TrainingMaterial } from '@/lib/training';
import { parseTrainingLookup, type TrainingLookup } from '@/lib/training-record';
import { createPortalTrainingLookup } from '@/lib/portal-client';
import { LANGUAGE_LOCALE } from '@/lib/i18n';
import { useI18n } from './I18nProvider';

type Props = {
  /** The caller must supply only materials authorized for the current tenant. */
  catalog?: TrainingCatalog;
  /** The company slug from the URL, for the "My Training" lookup. */
  companySlug?: string | null;
};

export default function TrainingPortal({ catalog = null, companySlug = null }: Props) {
  const { language, T } = useI18n();
  const locale = LANGUAGE_LOCALE[language];
  const [material, setMaterial] = useState<TrainingMaterial | null>(null);
  const [employeeCode, setEmployeeCode] = useState('');
  const [lookup, setLookup] = useState<TrainingLookup | null>(null);
  const [loading, setLoading] = useState(false);
  const [checkMessage, setCheckMessage] = useState('');
  const latestRequest = useRef(0);

  const loadLookup = useMemo(() => {
    if (!companySlug) return null;
    try { return createPortalTrainingLookup(companySlug, parseTrainingLookup); } catch { return null; }
  }, [companySlug]);

  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    [locale]
  );
  const numberFormat = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }), [locale]);
  const formatDay = (day: string) => {
    const date = new Date(`${day}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? day : dateFormat.format(date);
  };

  useEffect(() => {
    if (!material) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMaterial(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [material]);

  const { videos, modules } = splitTrainingCatalog(catalog);

  async function checkTraining(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = employeeCode.trim();
    const requestId = ++latestRequest.current;
    if (!code) { setLookup(null); setCheckMessage('Enter your Employee Code to check training.'); return; }
    if (!loadLookup) { setLookup(null); setLoading(false); setCheckMessage('Training lookup is not connected yet. No employee code was sent or saved.'); return; }
    setLookup(null); setCheckMessage(''); setLoading(true);
    try {
      const result = await loadLookup(code);
      if (requestId !== latestRequest.current) return;
      setLoading(false);
      if (!result.employee) { setCheckMessage('No employee found with this Employee Code.'); return; }
      setLookup(result);
    } catch {
      if (requestId !== latestRequest.current) return;
      setLoading(false);
      setCheckMessage('Training records could not be loaded. Check the connection and try again.');
    }
  }

  function materialList(items: readonly TrainingMaterial[]) {
    return <div className="training-master-list">{items.map((item) => <button type="button" className="training-master-material" key={item.id} onClick={() => setMaterial(item)}>
      <span className="training-material-symbol">{item.type === 'video' ? <PlayCircle size={21} /> : <FileText size={21} />}</span>
      <span className="training-material-copy"><b>{item.title}</b>{item.description && <small>{item.description}</small>}<span>{item.type === 'video' ? T('Video') : item.format.toUpperCase()}{item.type === 'video' && item.durationMinutes != null && item.durationMinutes >= 0 && <> · {T('{count} minutes', { count: new Intl.NumberFormat(locale).format(item.durationMinutes) })}</>}</span></span>
      <ChevronRight size={18} aria-hidden="true" />
    </button>)}</div>;
  }

  const preview = material ? trainingPreview(material) : null;
  const sandboxed = material?.type === 'module' && material.format === 'html';

  return <section className="page-panel training-portal training-master">
    <div className="page-heading training-page-heading">
      <div><span className="eyebrow">{T('LEARN & REFRESH')}</span><h1>{T('Training Management')}</h1><p>{T('Browse safety learning material and check your own training status.')}</p></div>
      <BookOpen size={28} aria-hidden="true" />
    </div>
    {catalog === null && <div className="training-preview-banner"><Info size={17} aria-hidden="true" /><span>{T('UI preview only. Training content and personal records are not connected.')}</span></div>}

    <div className="training-resource-grid">
      <section className="training-master-card training-resource-card training-video-card" aria-labelledby="training-videos-title">
        <div className="training-card-header"><span className="training-card-icon training-video-icon"><PlayCircle size={22} aria-hidden="true" /></span><div><h2 id="training-videos-title">{T('Training Videos')}</h2><p>{T('Choose a video to preview')}</p></div></div>
        {catalog === null ? <div className="training-resource-empty">{T('Training videos are not connected yet.')}</div>
          : videos.length ? materialList(videos) : <div className="training-resource-empty">{T('No training videos have been published yet.')}</div>}
      </section>
      <section className="training-master-card training-resource-card training-module-card-section" aria-labelledby="training-modules-title">
        <div className="training-card-header"><span className="training-card-icon training-module-icon"><BookOpen size={22} aria-hidden="true" /></span><div><h2 id="training-modules-title">{T('Training Modules')}</h2><p>{T('PPT, PDF and image resources')}</p></div></div>
        {catalog === null ? <div className="training-resource-empty">{T('Training modules are not connected yet.')}</div>
          : modules.length ? materialList(modules) : <div className="training-resource-empty">{T('No training material has been published yet.')}</div>}
      </section>
    </div>

    <section className="training-master-card training-progress-card" aria-labelledby="training-progress-title">
      <div className="training-card-header"><span className="training-card-icon progress"><CheckCircle2 size={21} aria-hidden="true" /></span><div><h2 id="training-progress-title">{T('My Training')}</h2><p>{T('Check your personal training progress')}</p></div></div>
      <form className="training-employee-lookup" onSubmit={checkTraining}>
        <label htmlFor="training-employee-code">{T('Employee Code')}</label>
        <div className="training-lookup-controls">
          <input id="training-employee-code" name="employeeCode" type="text" autoComplete="off" placeholder={T('Enter Employee Code')} value={employeeCode} required
            onChange={(event) => { setEmployeeCode(event.target.value); setCheckMessage(''); setLookup(null); latestRequest.current += 1; setLoading(false); }} />
          <button type="submit" className="primary-button" disabled={loading}>{loading ? T('Checking…') : T('Check Training')}</button>
        </div>
      </form>
      {loading && <div className="training-lookup-message" role="status">{T('Checking training records…')}</div>}
      {checkMessage && <div className="training-lookup-message" role="status">{T(checkMessage)}</div>}
      {lookup?.employee && <div className="training-results">
        <div className="training-employee-found">
          <span className="live-dot" />
          <b>{lookup.employee.name}</b>
          <span>{lookup.employee.empCode}</span>
          {lookup.employee.designation && <span>{lookup.employee.designation}</span>}
          {lookup.employee.siteName && <span>{lookup.employee.siteName}</span>}
        </div>
        <div className="training-count-grid">
          <div><small>{T('Completed so far')}</small><b>{lookup.completed}</b></div>
          <div><small>{T('Total')}</small><b>{lookup.total}</b></div>
          <div><small>{T('Hours')}</small><b>{numberFormat.format(lookup.hours)}</b></div>
          <div><small>{T('Pending')}</small><b>{lookup.total - lookup.completed}</b></div>
        </div>
        <div className="training-records">
          <h3>{T('Training records')}</h3>
          {lookup.records.length === 0 ? <div className="training-lookup-message">{T('No training records yet.')}</div>
            : lookup.records.map((record) => <div className="training-record" key={record.id}>
                <div className="training-record-head">
                  <span>{record.title}</span>
                  <small className={record.status}>{record.status === 'completed' ? T('Completed') : T('Pending')}</small>
                </div>
                <dl className="training-record-meta">
                  <div><dt>{T('Hours')}</dt><dd>{numberFormat.format(record.hours)}</dd></div>
                  <div><dt>{T('Venue')}</dt><dd>{record.venue || '—'}</dd></div>
                  <div><dt>{T('Date')}</dt><dd>{formatDay(record.heldOn)}</dd></div>
                  <div><dt>{T('Trainer')}</dt><dd>{record.trainer || '—'}</dd></div>
                </dl>
              </div>)}
        </div>
      </div>}
      <div className="training-privacy-note"><LockKeyhole size={16} aria-hidden="true" /><span>{T('Enter the Employee Code to see training records of any employee, from any location.')}</span></div>
    </section>

    {material && <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="training-material-title" onClick={(event) => { if (event.target === event.currentTarget) setMaterial(null); }}><div className="modal training-material-modal">
      <div className="modal-header"><div><span className="eyebrow">{T('TRAINING VIEWER')} · {material.type === 'video' ? T('Video') : material.format.toUpperCase()}</span><h2 id="training-material-title">{material.title}</h2></div><button className="close-button" type="button" onClick={() => setMaterial(null)} aria-label={T('Close training viewer')}><X /></button></div>
      {material.description && <p>{material.description}</p>}
      {!preview
        ? <div className="training-material-placeholder"><FileText size={27} /><b>{T('Learning material preview')}</b><small>{T('No link has been added for this material yet.')}</small></div>
        : <>
            <div className="training-material-viewer">
              {preview.kind === 'embed' && <iframe className="training-material-frame" src={preview.src} title={material.title} loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" {...(sandboxed ? { sandbox: 'allow-scripts allow-same-origin allow-popups allow-forms' } : {})} />}
              {preview.kind === 'video' && <video className="training-material-frame" src={preview.src} controls playsInline preload="metadata" />}
              {preview.kind === 'image' && <img className="training-material-image" src={preview.src} alt={material.title} referrerPolicy="no-referrer" />}
              {preview.kind === 'link' && <div className="training-material-placeholder"><FileText size={27} /><b>{T('Learning material preview')}</b><small>{T('This link cannot be previewed here. Open it in a new tab.')}</small></div>}
            </div>
            <a className="secondary-button full-button training-open-link" href={preview.href} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" /> {T('Open in new tab')}</a>
          </>}
      <button className="secondary-button full-button" type="button" onClick={() => setMaterial(null)}>{T('Close')}</button>
    </div></div>}
  </section>;
}
