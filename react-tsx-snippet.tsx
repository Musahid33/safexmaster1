'use client';
import { useState } from 'react';
import { useLocalData } from '@/hooks/useLocalData';
import { Search, Filter, ArrowUpDown } from 'lucide-react';

// Mock type matching your schema
type Report = {
  id: string;
  title: string;
  type: 'Hazard' | 'Near Miss' | 'Observation';
  status: 'Open' | 'In Progress' | 'Closed';
  date: string;
  reporter: string;
};

const INITIAL_REPORTS: Report[] = [
  { id: '1', title: 'Slippery Floor in Warehouse', type: 'Hazard', status: 'Open', date: '2026-10-25', reporter: 'John Doe' },
  { id: '2', title: 'Missing Guard on Machine B', type: 'Near Miss', status: 'In Progress', date: '2026-10-24', reporter: 'Jane Smith' },
];

export function ReportListPage() {
  const { data: reports, updateItem, deleteItem } = useLocalData<Report>('admin-reports', INITIAL_REPORTS);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'date' | 'title'>('date');

  // Filter & Sort Logic
  const filteredReports = reports
    .filter(r => 
      r.title.toLowerCase().includes(searchTerm.toLowerCase()) &&
      (filterType === 'All' || r.type === filterType)
    )
    .sort((a, b) => {
      if (sortBy === 'date') return new Date(b.date).getTime() - new Date(a.date).getTime();
      return a.title.localeCompare(b.title);
    });

  return (
    <div className="owner-card">
      <div className="owner-section-heading">
        <h2>Report Management</h2>
        <p>Track and manage safety incidents</p>
      </div>

      {/* Controls */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 20, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: 12, top: 10, color: '#758699' }} />
          <input
            type="text"
            placeholder="Search reports..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            style={{ width: '100%', padding: '8px 8px 8px 36px', borderRadius: 6, border: '1px solid #d0d7de' }}
          />
        </div>
        <select value={filterType} onChange={e => setFilterType(e.target.value)} style={{ padding: 8, borderRadius: 6, border: '1px solid #d0d7de' }}>
          <option value="All">All Types</option>
          <option value="Hazard">Hazard</option>
          <option value="Near Miss">Near Miss</option>
          <option value="Observation">Observation</option>
        </select>
        <button onClick={() => setSortBy(sortBy === 'date' ? 'title' : 'date')} style={{ padding: '8px 12px', borderRadius: 6, border: '1px solid #d0d7de', background: 'white' }}>
          <ArrowUpDown size={16} /> {sortBy === 'date' ? 'Newest First' : 'Alphabetical'}
        </button>
      </div>

      {/* Table */}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ borderBottom: '2px solid #e1e4e8' }}>
              <th style={{ textAlign: 'left', padding: 12, color: '#21374d' }}>Date</th>
              <th style={{ textAlign: 'left', padding: 12, color: '#21374d' }}>Title</th>
              <th style={{ textAlign: 'left', padding: 12, color: '#21374d' }}>Type</th>
              <th style={{ textAlign: 'left', padding: 12, color: '#21374d' }}>Status</th>
              <th style={{ textAlign: 'right', padding: 12, color: '#21374d' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredReports.length === 0 ? (
              <tr><td colSpan={5} style={{ textAlign: 'center', padding: 20, color: '#758699' }}>No reports found.</td></tr>
            ) : (
              filteredReports.map(report => (
                <tr key={report.id} style={{ borderBottom: '1px solid #e1e4e8' }}>
                  <td style={{ padding: 12 }}>{report.date}</td>
                  <td style={{ padding: 12, fontWeight: 500 }}>{report.title}</td>
                  <td style={{ padding: 12 }}>
                    <span style={{ 
                      padding: '2px 8px', borderRadius: 12, fontSize: 12, 
                      backgroundColor: report.type === 'Hazard' ? '#ffebe9' : '#e6f7ed',
                      color: report.type === 'Hazard' ? '#c5221f' : '#1b800d'
                    }}>
                      {report.type}
                    </span>
                  </td>
                  <td style={{ padding: 12 }}>
                    <select 
                      value={report.status} 
                      onChange={(e) => updateItem(report.id, { status: e.target.value as any })}
                      style={{ padding: 4, borderRadius: 4, border: '1px solid #d0d7de' }}
                    >
                      <option value="Open">Open</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </td>
                  <td style={{ padding: 12, textAlign: 'right' }}>
                    <button 
                      onClick={() => deleteItem(report.id)}
                      style={{ color: '#c5221f', background: 'none', border: 'none', cursor: 'pointer', fontSize: 14 }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}