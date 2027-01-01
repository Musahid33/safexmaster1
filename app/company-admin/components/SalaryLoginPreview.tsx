'use client';

import '../../salary-management/salary.css';

export function SalaryLoginPreview() {
  return (
    <main className="salary-shell">
      <section className="salary-card">
        <span className="salary-eyebrow">SAFEX · RESTRICTED WORKSPACE</span>
        <h1>Salary Management</h1>
        <p>Enter your separate salary-management credentials to continue.</p>
        <form className="salary-login-form" onSubmit={(event) => event.preventDefault()}>
          <label>
            Salary User ID
            <input name="username" autoComplete="username" placeholder="Enter user ID" required />
          </label>
          <label>
            Salary Password
            <input name="password" type="password" autoComplete="current-password" placeholder="Enter password" required />
          </label>
          <button type="submit">Sign in to Salary Management</button>
        </form>
        <p className="salary-hint">Salary credentials are separate from your Company Admin password.</p>
        <p className="salary-notice"><strong>Preview mode</strong><br />The login form is shown for UI preview. Credentials are managed by Super Admin in the live company workspace.</p>
      </section>
    </main>
  );
}
