import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Activity,
  CheckCircle2,
  CreditCard,
  HeartPulse,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import AnimatedPage from '../ui/AnimatedPage';
import ThemeToggle from '../ui/ThemeToggle';

const SHOWCASE_TOPICS = [
  {
    id: 'discovery',
    word: 'discovery',
    accent: '#2563eb',
    softBg: 'rgba(37, 99, 235, 0.1)',
    pillLabel: 'AI Plan Advisor',
    cardTitle: 'Personalized Plan Match',
    cardMetric: '98% Fit',
    cardSub: 'Age-verified recommendations from live catalog products',
    icon: Sparkles,
    highlights: ['Entry age checked automatically', 'Term, Health & Savings plans'],
  },
  {
    id: 'pricing',
    word: 'clarity',
    accent: '#059669',
    softBg: 'rgba(5, 150, 105, 0.1)',
    pillLabel: 'Installment Ledger',
    cardTitle: 'Transparent Payment Schedule',
    cardMetric: '1-Mo Grace',
    cardSub: 'Sequential settlement with clear due dates and penalty rules',
    icon: CreditCard,
    highlights: ['Partial payments from ₹0.01', 'Zero hidden fee surprises'],
  },
  {
    id: 'claims',
    word: 'protection',
    accent: '#6366f1',
    softBg: 'rgba(99, 102, 241, 0.1)',
    pillLabel: 'Claims & Rules',
    cardTitle: '4-Stage Claim Lifecycle',
    cardMetric: 'Verified',
    cardSub: 'Deterministic compliance gates paired with Spring AI insights',
    icon: ShieldCheck,
    highlights: ['Live document verification tracking', 'Audit-logged adjudication'],
  },
];

/**
 * Shared split-screen layout for authentication pages (Sign In and Sign Up).
 */
export default function AuthSplitLayout({ children }) {
  const shouldReduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || shouldReduceMotion) return;
    const timer = setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SHOWCASE_TOPICS.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [paused, shouldReduceMotion]);

  const activeTopic = SHOWCASE_TOPICS[activeIndex];
  const TopicIcon = activeTopic.icon;

  return (
    <AnimatedPage>
      <div className="login-split">
        <section
          className="auth-showcase"
          aria-label="HealthDekho Platform Overview"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          {/* Ambient drifting chromatic shapes */}
          <motion.div
            className="auth-orb auth-orb-blue"
            animate={shouldReduceMotion ? undefined : { x: [0, 18, 0], y: [0, -14, 0] }}
            transition={{ duration: 9, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden="true"
          />
          <motion.div
            className="auth-orb auth-orb-mint"
            animate={shouldReduceMotion ? undefined : { x: [0, -16, 0], y: [0, 16, 0] }}
            transition={{ duration: 11, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden="true"
          />
          <motion.div
            className="auth-orb auth-orb-violet"
            animate={shouldReduceMotion ? undefined : { scale: [1, 1.08, 1], y: [0, -10, 0] }}
            transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden="true"
          />

          {/* Top Brand Lockup */}
          <div className="auth-showcase-inner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span
                className="brand-mark"
                style={{ width: '40px', height: '40px', fontSize: '1rem', borderRadius: '11px' }}
              >
                HD
              </span>
              <div>
                <div className="auth-brand-title">HealthDekho IMS</div>
                <div className="auth-brand-sub">Insurance Operations &amp; Portfolio</div>
              </div>
            </div>

            {/* Main Kinetic Copy + Interactive Stage */}
            <div className="login-hero-details">
              <div className="auth-interactive-headline">
                <h1>
                  Insurance built around{' '}
                  <span className="auth-word-rotator">
                    {SHOWCASE_TOPICS.map((topic, idx) => {
                      const isCurrent = idx === activeIndex;
                      return (
                        <button
                          key={topic.id}
                          type="button"
                          className={`auth-word-btn ${isCurrent ? 'active' : ''}`}
                          style={isCurrent ? { color: topic.accent } : undefined}
                          onClick={() => {
                            setActiveIndex(idx);
                            setPaused(true);
                          }}
                          onFocus={() => {
                            setActiveIndex(idx);
                            setPaused(true);
                          }}
                        >
                          <span>{topic.word}</span>
                          {isCurrent && (
                            <motion.span
                              layoutId="auth-word-underline"
                              className="auth-word-underline"
                              style={{ background: topic.accent }}
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </span>
                </h1>

                <p className="auth-showcase-lead">
                  Click any pillar above to preview how HealthDekho connects coverage discovery, transparent
                  installments, and compliance-first claims.
                </p>
              </div>

              {/* Interactive Floating Stage */}
              <div className="auth-float-stage">
                {/* Floating Orbit Pill 1 */}
                <motion.div
                  className="auth-float-chip auth-float-chip-top"
                  animate={shouldReduceMotion ? undefined : { y: [-5, 5, -5] }}
                  transition={{ duration: 5.2, repeat: Infinity, ease: 'easeInOut' }}
                  whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.03 }}
                >
                  <HeartPulse size={15} color="#059669" />
                  <span>Term · Health · Savings</span>
                </motion.div>

                {/* Floating Orbit Pill 2 */}
                <motion.div
                  className="auth-float-chip auth-float-chip-bottom"
                  animate={shouldReduceMotion ? undefined : { y: [5, -5, 5] }}
                  transition={{ duration: 6.1, repeat: Infinity, ease: 'easeInOut' }}
                  whileHover={shouldReduceMotion ? undefined : { y: -3, scale: 1.03 }}
                >
                  <Activity size={15} color="#2563eb" />
                  <span>Live Age &amp; Rule Validation</span>
                </motion.div>

                {/* Central Morphing Interactive Preview Card */}
                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeTopic.id}
                    className="auth-stage-card"
                    initial={shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.98 }}
                    transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <div className="auth-stage-card-top">
                      <span
                        className="auth-stage-pill"
                        style={{ background: activeTopic.softBg, color: activeTopic.accent }}
                      >
                        <TopicIcon size={14} />
                        <span>{activeTopic.pillLabel}</span>
                      </span>
                      <span
                        className="auth-stage-metric tabular-nums"
                        style={{ color: activeTopic.accent }}
                      >
                        {activeTopic.cardMetric}
                      </span>
                    </div>

                    <h3 className="auth-stage-title">{activeTopic.cardTitle}</h3>
                    <p className="auth-stage-desc">{activeTopic.cardSub}</p>

                    <div className="auth-stage-checks">
                      {activeTopic.highlights.map((text) => (
                        <div key={text} className="auth-stage-check-row">
                          <CheckCircle2 size={15} color={activeTopic.accent} />
                          <span>{text}</span>
                        </div>
                      ))}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>

          <div className="auth-showcase-footer login-hero-details">
            <span>Stateless JWT security &amp; deterministic financial calculations</span>
            <div className="auth-dots" role="tablist" aria-label="Showcase slides">
              {SHOWCASE_TOPICS.map((topic, idx) => (
                <button
                  key={topic.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === activeIndex}
                  aria-label={`Show ${topic.pillLabel}`}
                  className={`auth-dot ${idx === activeIndex ? 'active' : ''}`}
                  style={idx === activeIndex ? { background: topic.accent } : undefined}
                  onClick={() => {
                    setActiveIndex(idx);
                    setPaused(true);
                  }}
                />
              ))}
            </div>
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
