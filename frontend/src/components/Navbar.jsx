import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="topbar">
      <NavLink to="/dashboard" className="brand">
        <span className="brand-mark">HD</span>
        <span>HealthDekho IMS</span>
      </NavLink>

      <nav className="nav-links" aria-label="Primary Navigation">
        <NavLink to="/dashboard" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Dashboard
        </NavLink>
        <NavLink to="/policy-holders" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Policy Holders
        </NavLink>
        <NavLink to="/recommendations" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          AI Advisor
        </NavLink>
        <NavLink to="/register-policy" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Register Policy
        </NavLink>
        <NavLink to="/payments" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Premium Payments
        </NavLink>
        <NavLink to="/search" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Policy Search
        </NavLink>
        <NavLink to="/claims" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
          Claims
        </NavLink>
      </nav>

      <div className="user-bar">
        {user && (
          <div className="user-pill">
            <strong>{user.fullName}</strong>
            <span>{user.role}</span>
          </div>
        )}
        <button type="button" className="btn btn-secondary btn-sm" onClick={handleLogout}>
          Sign Out
        </button>
      </div>
    </header>
  );
}
