import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractErrorMessage } from '../api/client';
import AuthSplitLayout from '../components/layout/AuthSplitLayout';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+]?[0-9\s-]{7,20}$/;

export default function SignupPage() {
  const { isAuthenticated, signup } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const todayIso = new Date().toISOString().split('T')[0];

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  if (isAuthenticated) {
    return <Navigate to="/dashboard" replace />;
  }

  const validateForm = () => {
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phone.trim();
    const nextErrors = {};

    if (!trimmedName || trimmedName.length < 2) {
      nextErrors.fullName = 'Full name must be at least 2 characters.';
    }
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      nextErrors.email = 'Enter a valid email address.';
    }
    if (!trimmedPhone || !PHONE_REGEX.test(trimmedPhone)) {
      nextErrors.phone = 'Enter a valid phone number (7–20 digits).';
    }
    if (!dateOfBirth) {
      nextErrors.dateOfBirth = 'Date of birth is required.';
    } else if (dateOfBirth > todayIso) {
      nextErrors.dateOfBirth = 'Date of birth cannot be in the future.';
    }
    if (!password || password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters.';
    }
    if (!confirmPassword || password !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }

    setFieldErrors(nextErrors);

    if (!trimmedName || !trimmedEmail || !trimmedPhone || !dateOfBirth || !password || !confirmPassword) {
      return 'Please complete all required fields to create your account.';
    }
    if (trimmedName.length < 2) return 'Full name must be at least 2 characters.';
    if (!EMAIL_REGEX.test(trimmedEmail)) return 'Please enter a valid email address.';
    if (!PHONE_REGEX.test(trimmedPhone)) return 'Please enter a valid phone number (7 to 20 digits).';
    if (dateOfBirth > todayIso) return 'Date of birth cannot be in the future.';
    if (password.length < 8) return 'Password must be at least 8 characters long.';
    if (password !== confirmPassword) return 'Passwords do not match.';
    return '';
  };

  const clearFieldError = (field) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => ({ ...prev, [field]: '' }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setSubmitting(true);
    try {
      const customer = await signup({
        fullName: fullName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        dateOfBirth,
        password,
      });
      toast.success(`Welcome to HealthDekho, ${customer.fullName}!`, 'Account Created');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Unable to create your account. Please try again.');
      setError(msg);
      toast.error(msg, 'Sign-Up Failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout>
      <div style={{ marginBottom: '1.3rem' }}>
        <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.5rem', fontWeight: 800 }}>Create your account</h2>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
          Register as a HealthDekho customer to explore plans, get AI guidance, and manage policies.
        </p>
      </div>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '0.1rem' }} />
          <div className="alert-content">{error}</div>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate>
        <div className="form-field" style={{ marginBottom: '0.9rem' }}>
          <label htmlFor="fullName">Full Name</label>
          <div className="input-wrap">
            <span className="input-icon-left">
              <User size={16} />
            </span>
            <input
              id="fullName"
              type="text"
              autoComplete="name"
              className={`has-left-icon ${fieldErrors.fullName ? 'field-invalid' : ''}`}
              placeholder="e.g., Priya Nair"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                clearFieldError('fullName');
              }}
              required
            />
          </div>
          {fieldErrors.fullName && <span className="field-error-text">{fieldErrors.fullName}</span>}
        </div>

        <div className="form-field" style={{ marginBottom: '0.9rem' }}>
          <label htmlFor="signup-email">Email Address</label>
          <div className="input-wrap">
            <span className="input-icon-left">
              <Mail size={16} />
            </span>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              className={`has-left-icon ${fieldErrors.email ? 'field-invalid' : ''}`}
              placeholder="name@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                clearFieldError('email');
              }}
              required
            />
          </div>
          {fieldErrors.email && <span className="field-error-text">{fieldErrors.email}</span>}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.85rem', marginBottom: '0.9rem' }}>
          <div className="form-field">
            <label htmlFor="phone">Phone Number</label>
            <div className="input-wrap">
              <span className="input-icon-left">
                <Phone size={16} />
              </span>
              <input
                id="phone"
                type="tel"
                autoComplete="tel"
                className={`has-left-icon ${fieldErrors.phone ? 'field-invalid' : ''}`}
                placeholder="9876543210"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  clearFieldError('phone');
                }}
                required
              />
            </div>
            {fieldErrors.phone && <span className="field-error-text">{fieldErrors.phone}</span>}
          </div>

          <div className="form-field">
            <label htmlFor="dateOfBirth">Date of Birth</label>
            <div className="input-wrap">
              <span className="input-icon-left">
                <Calendar size={16} />
              </span>
              <input
                id="dateOfBirth"
                type="date"
                max={todayIso}
                className={`has-left-icon ${fieldErrors.dateOfBirth ? 'field-invalid' : ''}`}
                value={dateOfBirth}
                onChange={(e) => {
                  setDateOfBirth(e.target.value);
                  clearFieldError('dateOfBirth');
                }}
                required
              />
            </div>
            {fieldErrors.dateOfBirth && <span className="field-error-text">{fieldErrors.dateOfBirth}</span>}
          </div>
        </div>

        <div className="form-field" style={{ marginBottom: '0.9rem' }}>
          <label htmlFor="signup-password">Password</label>
          <div className="input-wrap">
            <span className="input-icon-left">
              <Lock size={16} />
            </span>
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              className={`has-left-icon has-right-action ${fieldErrors.password ? 'field-invalid' : ''}`}
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                clearFieldError('password');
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

        <div className="form-field" style={{ marginBottom: '1.25rem' }}>
          <label htmlFor="confirmPassword">Confirm Password</label>
          <div className="input-wrap">
            <span className="input-icon-left">
              <Lock size={16} />
            </span>
            <input
              id="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              className={`has-left-icon has-right-action ${fieldErrors.confirmPassword ? 'field-invalid' : ''}`}
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                clearFieldError('confirmPassword');
              }}
              required
            />
            <button
              type="button"
              className="input-action-right"
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              onClick={() => setShowConfirmPassword((prev) => !prev)}
            >
              {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
          {fieldErrors.confirmPassword && <span className="field-error-text">{fieldErrors.confirmPassword}</span>}
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-lg"
          style={{ width: '100%' }}
          disabled={submitting}
        >
          <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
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
          Already have a HealthDekho account?
        </span>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%' }}
          onClick={() => navigate('/login')}
        >
          <ArrowLeft size={16} />
          <span>Back to Sign In</span>
        </button>
      </div>
    </AuthSplitLayout>
  );
}
