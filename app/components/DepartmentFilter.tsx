'use client';

import { Building2 } from 'lucide-react';
import { useI18n } from './I18nProvider';
import type { SiteDepartment } from '@/lib/types';

/**
 * The site's department drop-down.
 *
 * Rendered on every site-scoped screen — Life Saving Rules, document vault, report list and
 * the site feed — so "kis jagah ka, kis department ka" is answered the same way everywhere.
 * Options come from the site itself (`Site.departments`), never from a hardcoded list, and
 * the control hides itself when a site publishes no departments.
 */
export default function DepartmentFilter({
  departments,
  value,
  onChange,
  id = 'department-filter',
  label,
  className = ''
}: {
  departments: readonly SiteDepartment[];
  /** null = all departments (site-wide). */
  value: string | null;
  onChange: (department: string | null) => void;
  id?: string;
  label?: string;
  className?: string;
}) {
  const { T } = useI18n();
  if (departments.length === 0) return null;
  const text = label ?? T('Department');

  return <div className={`department-filter ${className}`.trim()}>
    <label className="department-filter-label" htmlFor={id}>
      <Building2 size={15} aria-hidden="true" />
      <span>{text}</span>
    </label>
    <select
      id={id}
      className="form-control department-filter-select"
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value || null)}
    >
      <option value="">{T('All departments')}</option>
      {departments.map((department) => (
        <option key={department.id} value={department.name}>
          {department.code ? `${department.name} (${department.code})` : department.name}
        </option>
      ))}
    </select>
  </div>;
}
