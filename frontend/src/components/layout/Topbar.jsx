import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import apiClient from '../../api/client';
import ThemeToggle from '../ui/ThemeToggle';
import { formatCurrency } from '../../utils/formatters';
import { getInitials } from './Sidebar';

const ROUTE_TITLES = {
  '/dashboard': 'Portfolio Dashboard',
  '/policy-holders': 'Policy Holders & Family',
  '/recommendations': 'AI Policy Advisor',
  '/register-policy': 'Policy Registration',
  '/payments': 'Premium Payments',
  '/search': 'Policy Search',
  '/claims': 'Claims & Adjudication',
};

export default function Topbar({ user, onOpenMobileMenu, onLogout }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const pageTitle = ROUTE_TITLES[pathname] || 'Portal';
  const isAdmin = user?.role === 'ADMIN';

  const [alertsOpen, setAlertsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [timelineAlerts, setTimelineAlerts] = useState([]);
  const containerRef = useRef(null);

  useEffect(() => {
    let active = true;
    async function loadAlerts() {
      if (!user) return;
      try {
        const res = await apiClient.get('/dashboard/timeline');
        if (active && Array.isArray(res.data?.items)) {
          setTimelineAlerts(res.data.items);
        }
      } catch {
        // Non-blocking topbar notification badge
      }
    }
    loadAlerts();
    return () => {
      active = false;
    };
  }, [user, pathname]);

  useEffect(() => {
    setAlertsOpen(false);
    setAccountOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setAlertsOpen(false);
        setAccountOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') {
        setAlertsOpen(false);
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const urgentAlerts = timelineAlerts.filter(
    (item) => item.severity === 'DANGER' || item.severity === 'WARNING'
  );

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
        >
          <Menu size={19} />
        </button>

        <nav className="topbar-breadcrumb" aria-label="Breadcrumb">
          <Link to="/dashboard" style={{ color: 'var(--text-muted)', fontWeight: 500 }}>
            HealthDekho
          </Link>
          <ChevronRight size={14} />
          <strong>{pageTitle}</strong>
        </nav>
      </div>

      <div className="topbar-right" ref={containerRef}>
        <ThemeToggle compact />

        {user && (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="topbar-icon-trigger"
              aria-label="Policy and payment notifications"
              aria-expanded={alertsOpen}
              onClick={() => {
                setAlertsOpen((prev) => !prev);
                setAccountOpen(false);
              }}
            >
              <Bell size={17} />
              {urgentAlerts.length > 0 && (
                <span className="topbar-alert-dot">{urgentAlerts.length}</span>
              )}
            </button>

            <AnimatePresence>
              {alertsOpen && (
                <motion.div
                  className="topbar-popover"
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                  role="region"
                  aria-label="Notifications"
                >
                  <div className="topbar-popover-header">
                    <strong style={{ fontSize: '0.9rem' }}>Alerts &amp; Deadlines</strong>
                    <span className="badge badge-neutral">{timelineAlerts.length} active</span>
                  </div>
                  <div className="topbar-popover-body">
                    {timelineAlerts.length === 0 ? (
                      <p style={{ margin: '0.5rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                        No pending payment deadlines or maturity alerts right now.
                      </p>
                    ) : (
                      timelineAlerts.slice(0, 5).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="option-card"
                          style={{ padding: '0.65rem 0.75rem', width: '100%' }}
                          onClick={() => {
                            setAlertsOpen(false);
                            navigate(`/payments?policyNumber=${encodeURIComponent(item.policyNumber)}`);
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: '0.5rem' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                              {item.title}
                            </span>
                            <span className="tabular-nums" style={{ fontWeight: 700, fontSize: '0.82rem', color: item.severity === 'DANGER' ? 'var(--danger)' : 'var(--brand-primary)' }}>
                              {formatCurrency(item.amountDue)}
                            </span>
                          </div>
                          <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            {item.policyNumber} · {item.detail}
                          </span>
                        </button>
                      ))
                    )}
                    {timelineAlerts.length > 0 && (
                      <Link
                        to="/dashboard"
                        className="btn btn-ghost btn-sm"
                        style={{ justifyContent: 'space-between' }}
                        onClick={() => setAlertsOpen(false)}
                      >
                        <span>View full timeline</span>
                        <ArrowRight size={14} />
                      </Link>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {user && (
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="account-trigger"
              aria-expanded={accountOpen}
              aria-label="Account menu"
              onClick={() => {
                setAccountOpen((prev) => !prev);
                setAlertsOpen(false);
              }}
            >
              <span className="avatar-circle sm">{getInitials(user.fullName)}</span>
              <span className="account-trigger-name">{user.fullName}</span>
              <ChevronDown size={14} color="var(--text-muted)" />
            </button>

            <AnimatePresence>
              {accountOpen && (
                <motion.div
                  className="topbar-popover"
                  style={{ width: '280px' }}
                  initial={{ opacity: 0, y: 6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.98 }}
                  transition={{ duration: 0.15 }}
                >
                  <div className="topbar-popover-header" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.35rem' }}>
                    <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{user.fullName}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{user.email}</div>
                    <span className={`role-chip ${isAdmin ? 'admin' : ''}`} style={{ marginTop: '0.2rem' }}>
                      {isAdmin ? <ShieldCheck size={13} /> : <UserCheck size={13} />}
                      <span>{isAdmin ? 'Operations Admin' : 'Customer Account'}</span>
                    </span>
                  </div>
                  <div className="topbar-popover-body">
                    {user.dateOfBirth && (
                      <div style={{ padding: '0.35rem 0.5rem', fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
                        <span>Date of Birth</span>
                        <strong className="tabular-nums">{user.dateOfBirth}</strong>
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      style={{ width: '100%', justifyContent: 'flex-start' }}
                      onClick={() => {
                        setAccountOpen(false);
                        onLogout?.();
                      }}
                    >
                      <LogOut size={14} />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </header>
  );
}
