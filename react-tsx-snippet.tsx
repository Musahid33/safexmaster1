'use client';
import { useState, useEffect } from 'react';

export function MyProfile() {
  const [profile, setProfile] = useState({
    name: 'Admin User',
    email: 'admin@safex-demo.com',
    phone: '+91 98765 43210',
    role: 'Safety Officer'
  });

  useEffect(() => {
    const saved = localStorage.getItem('admin-profile');
    if (saved) setProfile(JSON.parse(saved));
  }, []);

  const handleSave = () => {
    localStorage.setItem('admin-profile', JSON.stringify(profile));
    alert('Profile updated successfully!');
  };

  return (
    <div className="owner-card" style={{ maxWidth: 600, margin: '0 auto' }}>
      <h2>My Profile</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, marginTop: 20 }}>
        {Object.entries(profile).map(([key, value]) => (
          <div key={key}>
            <label style={{ display: 'block', fontSize: 12, color: '#21374d', marginBottom: 4, textTransform: 'capitalize' }}>{key.replace(/([A-Z])/g, ' $1')}</label>
            <input
              value={value}
              onChange={e => setProfile({ ...profile, [key]: e.target.value })}
              style={{ width: '100%', padding: 10, borderRadius: 6, border: '1px solid #d0d7de', fontSize: 14 }}
            />
          </div>
        ))}
        <button onClick={handleSave} style={{ padding: 12, borderRadius: 6, background: '#2469aa', color: 'white', border: 'none', fontWeight: 600, cursor: 'pointer' }}>
          Save Changes
        </button>
      </div>
    </div>
  );
}