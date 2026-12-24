'use client';
import { useEffect, useState } from 'react';

/** Database logo when valid; short name or company initials if unavailable/broken. */
export function CompanyBrandMark({ logoPath, shortName, companyName, className }: { logoPath?: string | null; shortName?: string | null; companyName?: string | null; className: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [logoPath]);
  const initials = (companyName ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
  return <span className={className} aria-label={companyName ? `${companyName} logo` : 'Company logo'}>
    {logoPath && !failed ? <img src={logoPath} alt="" onError={() => setFailed(true)} /> : <span className="company-short-name">{shortName || initials || '—'}</span>}
  </span>;
}
