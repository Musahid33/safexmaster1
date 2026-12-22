'use client';
import { useState } from 'react';

type DataPoint = { label: string; value: number; color: string };

export function PreviewAnalyticsChart({ data }: { data: DataPoint[] }) {
  const [hovered, setHovered] = useState<string | null>(null);
  const max = Math.max(...data.map(d => d.value), 1);

  return (
    <div className="owner-card" style={{ padding: 20 }}>
      <div className="owner-section-heading">
        <div>
          <div className="owner-eyebrow">PREVIEW <span>/</span> REPORTS</div>
          <h2>Trend Overview</h2>
          <p>Interactive breakdown (demo data)</p>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', height: 180, gap: 12, marginTop: 16 }}>
        {data.map(d => {
          const heightPct = (d.value / max) * 100;
          const isHovered = hovered === d.label;
          return (
            <div
              key={d.label}
              style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}
              onMouseEnter={() => setHovered(d.label)}
              onMouseLeave={() => setHovered(null)}
            >
              <div
                style={{
                  width: '100%',
                  height: `${heightPct}%`,
                  backgroundColor: d.color,
                  borderRadius: '6px 6px 0 0',
                  transition: 'all 0.2s',
                  opacity: isHovered ? 1 : 0.85,
                  transform: isHovered ? 'scaleY(1.05)' : 'none'
                }}
              />
              <span style={{ fontSize: 10, color: '#758699', textAlign: 'center' }}>{d.label}</span>
              {isHovered && (
                <span style={{ fontSize: 11, fontWeight: 700, color: '#20394f' }}>{d.value}</span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function exportToCSV(rows: Record<string, unknown>[]) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const csv = [
    headers.join(','),
    ...rows.map(row => headers.map(h => `"${String(row[h] ?? '').replace(/"/g, '""')}"`).join(','))
  ].join('\n');
  return csv;
}