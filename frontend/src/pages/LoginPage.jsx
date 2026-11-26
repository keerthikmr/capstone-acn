import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Lock,
  Mail,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractErrorMessage } from '../api/client';
import AuthSplitLayout from '../components/layout/AuthSplitLayout';

const DEMO_ACCOUNTS = [
  { label: 'Aarav Sharma', role: 'Customer', email: 'aarav.sharma@example.com' },
  { label: 'Meera Iyer', role: 'Customer', email: 'meera.iyer@example.com' },
  { label: 'Rohan Verma', role: 'New Customer', email: 'rohan.verma@example.com' },
  { label: 'Operations Admin', role: 'Admin', email: 'ops.admin@healthdekho.com' },
];

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showDemo, setShowDemo] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const nextFieldErrors = {};
    if (!email.trim()) nextFieldErrors.email = 'Email address is required.';
    if (!password) nextFieldErrors.password = 'Password is required.';
    setFieldErrors(nextFieldErrors);

    if (Object.keys(nextFieldErrors).length > 0) {
      setError('Please enter both your email address and password.');
      return;
    }

    setSubmitting(true);
    try {
      const customer = await login(email.trim(), password);
      toast.success(`Welcome back, ${customer.fullName}!`, 'Signed In');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Invalid email or password.');
      setError(msg);
      toast.error(msg, 'Sign-In Failed');
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail, label) => {
    setEmail(demoEmail);
    setPassword('Password@123');
    setError('');
    setFieldErrors({});
    toast.info(`Credentials filled for ${label}. Click Sign In to continue.`, 'Demo Account Ready');
  };

  return (
    <AuthSplitLayout>
      <div style={{ marginBottom: '1.4rem' }}>
        <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.5rem', fontWeight: 800 }}>Sign in to your account</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Enter your registered email and password to access your portal.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-field" style={{ marginBottom: '1rem' }}>
          <label htmlFor="email">Email Address</label>
          <div className="input-wrap">
            <span className="input-icon-left">
              <Mail size={16} />
            </span>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className={`has-left-icon ${fieldErrors.email ? 'field-invalid' : ''}`}
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
              }}
              required
            />
          </div>
          {fieldErrors.email && <span className="field-error-text">{fieldErrors.email}</span>}
        </div>

        <div className="form-field" style={{ marginBottom: '1.3rem' }}>
          <label htmlFor="password">Password</label>
          <div className="input-wrap">
            <span className="input-icon-left">
              <Lock size={16} />
            </span>
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              className={`has-left-icon has-right-action ${fieldErrors.password ? 'field-invalid' : ''}`}
              placeholder="Enter your password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
              }}
              required
            />
            <button
              type="button"
              className="input-action-right"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((prev) => !prev)}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {fieldErrors.password && <span className="field-error-text">{fieldErrors.password}</span>}
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-lg"
          style={{ width: '100%' }}
          disabled={submitting}
        >
          <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
          {!submitting && <ArrowRight size={17} />}
        </button>
      </form>

      <div
        style={{
          marginTop: '1.25rem',
          paddingTop: '1rem',
          borderTop: '1px solid var(--border-subtle)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.55rem',
          alignItems: 'center',
        }}
      >
        <span style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
          New to HealthDekho IMS?
        </span>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%' }}
          onClick={() => navigate('/signup')}
        >
          <UserPlus size={16} />
          <span>Create New Account</span>
        </button>
      </div>

      <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          style={{ width: '100%', justifyContent: 'space-between', padding: '0.45rem 0.6rem' }}
          onClick={() => setShowDemo((prev) => !prev)}
          aria-expanded={showDemo}
        >
          <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Demo Sandbox Accounts
          </span>
          {showDemo ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        <AnimatePresence>
          {showDemo && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              style={{ overflow: 'hidden' }}
            >
              <div style={{ paddingTop: '0.65rem' }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                  Click a profile to autofill credentials (password: <code className="id-code">Password@123</code>):
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.45rem' }}>
                  {DEMO_ACCOUNTS.map((acct) => (
                    <button
                      key={acct.email}
                      type="button"
                      className="option-card"
                      style={{ padding: '0.55rem 0.7rem' }}
                      onClick={() => fillDemo(acct.email, acct.label)}
                    >
                      <span className="option-card-title" style={{ fontSize: '0.8rem' }}>
                        {acct.label}
                      </span>
                      <span className="option-card-sub" style={{ fontSize: '0.72rem' }}>
                        {acct.role}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </AuthSplitLayout>
  );
}
