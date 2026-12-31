import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, ShieldCheck, X } from 'lucide-react';

export default function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="navbar-brand" onClick={() => setMenuOpen(false)}>
          <span className="navbar-brand-badge">
            <ShieldCheck size={19} aria-hidden="true" />
          </span>
          <span className="navbar-brand-text">
            <span>CIN &amp; LLPIN Checker</span>
            <span className="navbar-brand-sub">Entity Verification Platform</span>
          </span>
        </Link>

        <button
          type="button"
          className="mobile-menu-btn"
          aria-expanded={menuOpen}
          aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          onClick={() => setMenuOpen((prev) => !prev)}
        >
          {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>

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
            Verify Identifier
          </NavLink>
          <NavLink
            to="/bulk"
            className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            Bulk Verify
          </NavLink>
          <NavLink
            to="/guide"
            className={({ isActive }) => `nav-link ${isActive ? 'nav-link--active' : ''}`}
            onClick={() => setMenuOpen(false)}
          >
            Format Guide
          </NavLink>
        </nav>
      </div>
    </header>
  );
}
