import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { extractErrorMessage } from '../api/client';
import AnimatedPage from '../components/ui/AnimatedPage';
import ThemeToggle from '../components/ui/ThemeToggle';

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
    toast.info(`Credentials filled for ${label}. Click Sign In to continue.`, 'Demo Account Ready');
  };

  return (
    <AnimatedPage>
      <div className="login-split">
        <section className="login-hero" aria-label="HealthDekho Platform Overview">
          <div className="login-hero-glow" />

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span
                className="brand-mark"
                style={{ width: '44px', height: '44px', fontSize: '1.05rem', borderRadius: '12px' }}
              >
                HD
              </span>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '1.2rem' }}>
                  HealthDekho IMS
                </div>
                <div style={{ fontSize: '0.75rem', opacity: 0.78, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                  Customer &amp; Policy Operations
                </div>
              </div>
            </div>

            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              style={{
                color: 'var(--brand-hero-text)',
                fontSize: 'clamp(1.75rem, 3vw, 2.4rem)',
                lineHeight: 1.18,
                marginTop: '2.5rem',
                marginBottom: '0.85rem',
                maxWidth: '18ch',
              }}
            >
              Clarity and confidence for every policy you hold.
            </motion.h1>
            <p style={{ color: 'var(--brand-hero-muted)', fontSize: '0.98rem', maxWidth: '46ch', margin: 0 }}>
              View your active insurance portfolio, get Spring AI plan guidance, register eligible coverage, and
              manage installment payments in one unified portal.
            </p>

            <motion.div
              className="login-feature-list"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
            >
              <div className="login-feature-card">
                <Sparkles size={20} color="var(--brand-hero-accent)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
                <div>
                  <strong style={{ display: 'block', fontSize: '0.93rem' }}>AI-Guided Plan Discovery</strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--brand-hero-muted)' }}>
                    Age-verified recommendations grounded strictly in live active catalog plans.
                  </span>
                </div>
              </div>
              <div className="login-feature-card">
                <ShieldCheck size={20} color="var(--brand-hero-accent)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
                <div>
                  <strong style={{ display: 'block', fontSize: '0.93rem' }}>Deterministic Policy Registration</strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--brand-hero-muted)' }}>
                    Automatic entry-age validation, maturity dates, and full installment schedule creation.
                  </span>
                </div>
              </div>
              <div className="login-feature-card">
                <CreditCard size={20} color="var(--brand-hero-accent)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
                <div>
                  <strong style={{ display: 'block', fontSize: '0.93rem' }}>Transparent Installment Ledger</strong>
                  <span style={{ fontSize: '0.82rem', color: 'var(--brand-hero-muted)' }}>
                    Pay partially or sequentially across cycles with clear grace-period and late-fee visibility.
                  </span>
                </div>
              </div>
            </motion.div>
          </div>

          <div style={{ fontSize: '0.78rem', color: 'var(--brand-hero-subtle)', marginTop: '2rem' }}>
            Secured with stateless JWT authentication &amp; deterministic BigDecimal financial rules.
          </div>
        </section>

        <section className="login-form-pane">
          <div className="login-theme-corner">
            <ThemeToggle />
          </div>

          <motion.div
            className="login-card"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28 }}
          >
            <div style={{ marginBottom: '1.5rem' }}>
              <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.55rem' }}>Sign in to your account</h2>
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
                    <Mail size={17} />
                  </span>
                  <input
                    id="email"
                    type="email"
                    autoComplete="email"
                    className="has-left-icon"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-field" style={{ marginBottom: '1.35rem' }}>
                <label htmlFor="password">Password</label>
                <div className="input-wrap">
                  <span className="input-icon-left">
                    <Lock size={17} />
                  </span>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    className="has-left-icon has-right-action"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="input-action-right"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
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

            <div style={{ marginTop: '1.4rem', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)' }}>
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
                    transition={{ duration: 0.2 }}
                    style={{ overflow: 'hidden' }}
                  >
                    <div style={{ paddingTop: '0.65rem' }}>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                        Click any profile below to autofill credentials (Default customer password: <code>Password@123</code>):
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
                            <span className="option-card-sub" style={{ fontSize: '0.71rem' }}>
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
          </motion.div>
        </section>
      </div>
    </AnimatedPage>
  );
}
