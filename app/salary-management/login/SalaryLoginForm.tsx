'use client';
import { useActionState } from 'react';
import { salaryLogin } from '../actions';

export function SalaryLoginForm() {
  const [state, action, pending] = useActionState(salaryLogin, { error: '' });
  return <form action={action} className="salary-login-form">
    <label>Salary username<input name="username" autoComplete="username" minLength={3} maxLength={64} required /></label>
    <label>Salary password<input name="password" type="password" autoComplete="current-password" maxLength={1024} required /></label>
    {state.error && <p role="alert" className="salary-login-error">{state.error}</p>}
    <button type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
  </form>;
}
