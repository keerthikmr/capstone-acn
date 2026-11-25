import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { extractErrorMessage } from '../api/client';

const DEMO_ACCOUNTS = [
  { label: 'Aarav (Customer)', email: 'aarav.sharma@example.com' },
  { label: 'Meera (Customer)', email: 'meera.iyer@example.com' },
  { label: 'Rohan (Customer)', email: 'rohan.verma@example.com' },
  { label: 'Operations Admin', email: 'ops.admin@healthdekho.com' },
];

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      await login(email.trim(), password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail) => {
    setEmail(demoEmail);
    setPassword('Password@123');
    setError('');
  };

  return (
    <div className="login-wrapper">
      <div className="login-card">
        <div className="brand" style={{ marginBottom: '0.75rem' }}>
          <span className="brand-mark">HD</span>
          <span>HealthDekho Insurance</span>
        </div>
        <h1 style={{ margin: '0 0 0.25rem', fontSize: '1.45rem' }}>Sign In</h1>
        <p style={{ margin: '0 0 1.25rem', color: 'var(--text-muted)', fontSize: '0.92rem' }}>
          Access your policies, AI advisor, premium schedules, and coverage options.
        </p>

        {error && <div className="alert alert-error" role="alert">{error}</div>}

        <form onSubmit={handleSubmit} noValidate>
          <div className="form-field" style={{ marginBottom: '0.9rem' }}>
            <label htmlFor="email">Email Address</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>

          <div className="form-field" style={{ marginBottom: '1.1rem' }}>
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={submitting}>
            {submitting ? 'Signing In...' : 'Sign In'}
          </button>
        </form>

        <div className="demo-accounts">
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            Demo Seeded Accounts (Password: <code>Password@123</code>):
          </div>
          <div className="demo-chip-list">
            {DEMO_ACCOUNTS.map((acct) => (
              <button
                key={acct.email}
                type="button"
                className="demo-chip"
                onClick={() => fillDemo(acct.email)}
              >
                {acct.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
