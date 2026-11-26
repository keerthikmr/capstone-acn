import { motion } from 'framer-motion';
import { CreditCard, ShieldCheck, Sparkles } from 'lucide-react';
import AnimatedPage from '../ui/AnimatedPage';
import ThemeToggle from '../ui/ThemeToggle';

/**
 * Shared split-screen layout for authentication pages (Sign In and Sign Up).
 */
export default function AuthSplitLayout({ children }) {
  return (
    <AnimatedPage>
      <div className="login-split">
        <section className="login-hero" aria-label="HealthDekho Platform Overview">
          <div className="login-hero-glow" />

          <div style={{ position: 'relative', zIndex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span
                className="brand-mark"
                style={{ width: '40px', height: '40px', fontSize: '1rem', borderRadius: '10px' }}
              >
                HD
              </span>
              <div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '1.15rem' }}>
                  HealthDekho IMS
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--brand-hero-subtle)' }}>
                  Insurance Portfolio &amp; Operations
                </div>
              </div>
            </div>

            <div className="login-hero-details">
              <motion.h1
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                style={{
                  color: 'var(--brand-hero-text)',
                  fontSize: 'clamp(1.75rem, 3vw, 2.35rem)',
                  lineHeight: 1.15,
                  marginTop: '2.5rem',
                  marginBottom: '0.85rem',
                  maxWidth: '18ch',
                }}
              >
                Clarity and control for every policy you hold.
              </motion.h1>
              <p style={{ color: 'var(--brand-hero-muted)', fontSize: '0.95rem', maxWidth: '44ch', margin: 0 }}>
                Monitor active coverage, evaluate Spring AI recommendations, register eligible plans, and settle
                installments with complete financial transparency.
              </p>

              <motion.div
                className="login-feature-list"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.06 }}
              >
                <div className="login-feature-card">
                  <Sparkles size={19} color="var(--brand-hero-accent)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.92rem' }}>AI-Guided Plan Discovery</strong>
                    <span style={{ fontSize: '0.82rem', color: 'var(--brand-hero-muted)' }}>
                      Age-verified recommendations grounded strictly in live catalog plans.
                    </span>
                  </div>
                </div>
                <div className="login-feature-card">
                  <ShieldCheck size={19} color="var(--brand-hero-accent)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.92rem' }}>Deterministic Policy Ledger</strong>
                    <span style={{ fontSize: '0.82rem', color: 'var(--brand-hero-muted)' }}>
                      Automated entry-age checks, maturity tracking, and installment schedules.
                    </span>
                  </div>
                </div>
                <div className="login-feature-card">
                  <CreditCard size={19} color="var(--brand-hero-accent)" style={{ flexShrink: 0, marginTop: '0.15rem' }} />
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.92rem' }}>Transparent Claims &amp; Billing</strong>
                    <span style={{ fontSize: '0.82rem', color: 'var(--brand-hero-muted)' }}>
                      Sequential installment settlement, grace tracking, and compliance-gated claims.
                    </span>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>

          <div
            className="login-hero-details"
            style={{ position: 'relative', zIndex: 1, fontSize: '0.8rem', color: 'var(--brand-hero-subtle)', marginTop: '2rem' }}
          >
            Protected with stateless JWT authentication and deterministic financial rules.
          </div>
        </section>

        <section className="login-form-pane">
          <div className="login-theme-corner">
            <ThemeToggle />
          </div>

          <motion.div
            className="login-card"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24 }}
          >
            {children}
          </motion.div>
        </section>
      </div>
    </AnimatedPage>
  );
}
