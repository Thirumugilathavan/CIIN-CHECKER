import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, ShieldCheck, X } from 'lucide-react';

export default function Navbar({ health }) {
  const [menuOpen, setMenuOpen] = useState(false);

  const pillClass =
    health?.status === 'connected'
      ? 'health-pill health-pill--connected'
      : health?.status === 'checking'
        ? 'health-pill health-pill--checking'
        : 'health-pill health-pill--disconnected';

  const statusText =
    health?.status === 'connected'
      ? 'API & DB Connected'
      : health?.status === 'checking'
        ? 'Checking DB...'
        : 'DB Unavailable';

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand" onClick={() => setMenuOpen(false)}>
          <span className="navbar-brand-badge">
            <ShieldCheck size={18} aria-hidden="true" />
          </span>
          <span>CIN &amp; LLPIN Checker</span>
        </Link>

        <div className="navbar-right">
          <span className={pillClass} title={health?.message || statusText}>
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                backgroundColor: 'currentColor',
              }}
              aria-hidden="true"
            />
            <span className="health-pill-text">{statusText}</span>
          </span>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
          </button>
        </div>

        <nav
          aria-label="Primary navigation"
          className={`navbar-links ${menuOpen ? 'navbar-links--open' : ''}`}
        >
          <NavLink
            to="/"
            end
            className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            Home
          </NavLink>
          <NavLink
            to="/checker"
            className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            Checker
          </NavLink>
          <NavLink
            to="/about"
            className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            About &amp; Format Rules
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
