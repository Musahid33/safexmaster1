'use client';
import { useState } from 'react';
import { useLocalData } from '@/hooks/useLocalData';
import { Plus, UserCheck, UserX } from 'lucide-react';

type Employee = {
  id: string;
  name: string;
  role: string;
  department: string;
  isActive: boolean;
};

const INITIAL_EMPLOYEES: Employee[] = [
  { id: '1', name: 'Amit Kumar', role: 'Operator', department: 'Production', isActive: true },
  { id: '2', name: 'Priya Singh', role: 'Supervisor', department: 'Quality', isActive: true },
];

export function EmployeeManagement() {
  const { data: employees, addItem, updateItem, deleteItem } = useLocalData<Employee>('admin-employees', INITIAL_EMPLOYEES);
  const [showForm, setShowForm] = useState(false);
  const [newEmp, setNewEmp] = useState({ name: '', role: '', department: '' });

  const handleAdd = () => {
    if (!newEmp.name || !newEmp.role) return;
    addItem({ ...newEmp, isActive: true });
    setNewEmp({ name: '', role: '', department: '' });
    setShowForm(false);
  };

  return (
    <div className="owner-card">
      <div className="owner-section-heading">
        <div>
          <h2>Employee Directory</h2>
          <p>Manage workforce records</p>
        </div>
        <button onClick={() => setShowForm(!showForm)} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 16px', borderRadius: 6, background: '#2469aa', color: 'white', border: 'none', cursor: 'pointer' }}>
          <Plus size={16} /> Add Employee
        </button>
      </div>

      {showForm && (
        <div style={{ background: '#f6f8fa', padding: 16, borderRadius: 8, marginBottom: 20, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: 1, minWidth: 150 }}>
            <label style={{ fontSize: 12, color: '#21374d', display: 'block', marginBottom: 4 }}>Name</label>
            <input value={newEmp.name} onChange={e => setNewEmp({...newEmp, name: e.target.value})} style={{ width: '100%', padding: 8, borderRadius: 4, border: '1px solid #d0d7de' }} />
          </div>
          <div style={{ flex: 1, minWidth: 150 }}>
            <label style={{ fontSize: 12, color: '#21374d', display: 'block', marginBottom: 4 }}>Role</label>
            <input value={newEmp.role} onChange={e => setNewEmp({...newEmp, role: e.target.value})} style={{ width: '100%', padding: 8, borderRadius: 4, border: '1px solid #d0d7de' }} />
          </div>
          <div style={{ flex: 1, minWidth: 150 }}>
            <label style={{ fontSize: 12, color: '#21374d', display: 'block', marginBottom: 4 }}>Department</label>
            <input value={newEmp.department} onChange={e => setNewEmp({...newEmp, department: e.target.value})} style={{ width: '100%', padding: 8, borderRadius: 4, border: '1px solid #d0d7de' }} />
          </div>
          <button onClick={handleAdd} style={{ padding: '8px 16px', borderRadius: 4, background: '#1b800d', color: 'white', border: 'none', cursor: 'pointer' }}>Save</button>
          <button onClick={() => setShowForm(false)} style={{ padding: '8px 16px', borderRadius: 4, background: '#fff', color: '#21374d', border: '1px solid #d0d7de', cursor: 'pointer' }}>Cancel</button>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 16 }}>
        {employees.map(emp => (
          <div key={emp.id} style={{ border: '1px solid #d0d7de', borderRadius: 8, padding: 16, background: emp.isActive ? '#fff' : '#f6f8fa' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start' }}>
              <div>
                <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>{emp.name}</h3>
                <p style={{ margin: 0, color: '#758699', fontSize: 14 }}>{emp.role} • {emp.department}</p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => updateItem(emp.id, { isActive: !emp.isActive })} title={emp.isActive ? 'Archive' : 'Activate'}>
                  {emp.isActive ? <UserCheck size={18} color="#1b800d" /> : <UserX size={18} color="#758699" />}
                </button>
                <button onClick={() => deleteItem(emp.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c5221f' }}>×</button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}