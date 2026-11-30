import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractErrorMessage } from '../api/client';
import AuthSplitLayout from '../components/layout/AuthSplitLayout';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    const trimmedEmail = email.trim();
    const nextFieldErrors = {};
    if (!trimmedEmail) {
      nextFieldErrors.email = 'Email address is required.';
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      nextFieldErrors.email = 'Please enter a valid email address.';
    }
    if (!password) {
      nextFieldErrors.password = 'Password is required.';
    }
    setFieldErrors(nextFieldErrors);

    if (Object.keys(nextFieldErrors).length > 0) {
      setError(
        nextFieldErrors.email || nextFieldErrors.password || 'Please enter a valid email address and password.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const customer = await login(trimmedEmail, password);
      toast.success(`Welcome back, ${customer.customerName}!`, 'Signed In');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Invalid email or password.');
      setError(msg);
      toast.error(msg, 'Sign-In Failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout>
      <div style={{ marginBottom: '1.4rem' }}>
        <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.5rem', fontWeight: 800 }}>Sign in to your account</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Enter your registered email address and portal password to access your HealthDekho account.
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
    </AuthSplitLayout>
  );
}
