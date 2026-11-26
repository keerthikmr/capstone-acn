import { NavLink, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  CreditCard,
  FileCheck2,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Coverage & Family',
    items: [
      { to: '/policy-holders', label: 'Policy Holders', icon: Users },
      { to: '/recommendations', label: 'AI Advisor', icon: Sparkles },
      { to: '/register-policy', label: 'Register Policy', icon: FilePlus2 },
    ],
  },
  {
    label: 'Billing & Operations',
    items: [
      { to: '/payments', label: 'Premium Payments', icon: CreditCard },
      { to: '/search', label: 'Policy Search', icon: Search },
      { to: '/claims', label: 'Claims', icon: FileCheck2 },
    ],
  },
];

function getInitials(name) {
  if (!name) return 'HD';
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export default function Sidebar({
  user,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onLogout,
}) {
  const { pathname } = useLocation();

  return (
    <>
      {mobileOpen && (
        <div
          className="mobile-drawer-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}
      <aside
        className={`sidebar ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Primary Sidebar Navigation"
      >
        <div className="sidebar-header">
          <NavLink to="/dashboard" className="brand-link" onClick={onCloseMobile}>
            <span className="brand-mark">HD</span>
            {(!collapsed || mobileOpen) && (
              <span className="brand-text">
                <span className="brand-name">HealthDekho</span>
                <span className="brand-tagline">Insurance Portal</span>
              </span>
            )}
          </NavLink>

          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          {mobileOpen && (
            <button
              type="button"
              className="icon-btn"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
            >
              <X size={16} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav" aria-label="Primary Navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <div className="nav-group-label">{group.label}</div>
              <div className="nav-group-list">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = pathname === item.to;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={onCloseMobile}
                      title={collapsed ? item.label : undefined}
                      className={`sidebar-link ${isActive ? 'active' : ''}`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active-indicator"
                          className="sidebar-active-bg"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        />
                      )}
                      <Icon size={18} strokeWidth={1.9} />
                      <span className="sidebar-link-label">{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          {user && (
            <div className="sidebar-user-card">
              <div className="avatar-circle">{getInitials(user.fullName)}</div>
              <div className="sidebar-footer-meta" style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: '0.84rem',
                    color: 'var(--text-primary)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {user.fullName}
                </div>
                <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  {user.role === 'ADMIN' ? 'Operations Admin' : 'Policyholder'}
                </div>
              </div>
            </div>
          )}

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ width: '100%', justifyContent: collapsed && !mobileOpen ? 'center' : 'flex-start' }}
            onClick={onLogout}
            title="Sign Out"
          >
            <LogOut size={15} />
            <span className="sidebar-link-label">Sign Out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
