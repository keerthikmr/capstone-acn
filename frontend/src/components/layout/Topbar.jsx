import { ChevronRight, Menu, ShieldCheck, UserCheck } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import ThemeToggle from '../ui/ThemeToggle';

const ROUTE_TITLES = {
  '/dashboard': 'Customer Dashboard',
  '/policy-holders': 'Policy Holders & Family',
  '/recommendations': 'AI Insurance Policy Advisor',
  '/register-policy': 'Policy Registration & Configurator',
  '/payments': 'Premium Payment Management',
  '/search': 'Customer Policy Search',
  '/claims': 'Claims & AI Adjudication',
};

export default function Topbar({ user, onOpenMobileMenu }) {
  const { pathname } = useLocation();
  const pageTitle = ROUTE_TITLES[pathname] || 'Portal';
  const isAdmin = user?.role === 'ADMIN';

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

      <div className="topbar-right">
        <ThemeToggle compact />
        {user && (
          <span className={`role-chip ${isAdmin ? 'admin' : ''}`}>
            {isAdmin ? <ShieldCheck size={14} /> : <UserCheck size={14} />}
            <span className="role-chip-text">
              {isAdmin ? 'OPERATIONS ADMIN' : 'CUSTOMER ACCOUNT'}
            </span>
          </span>
        )}
      </div>
    </header>
  );
}
