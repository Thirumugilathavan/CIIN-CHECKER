import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import { useVerification } from './hooks/useVerification';
import GuidePage from './pages/GuidePage';
import NotFound from './pages/NotFound';
import VerifyPage from './pages/VerifyPage';

export default function App() {
  const verification = useVerification('CIN');

  return (
    <BrowserRouter>
      <div className="app-shell">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <Navbar />

        <main id="main-content" className="page-container">
          <Routes>
            <Route path="/" element={<VerifyPage verification={verification} />} />
            <Route
              path="/bulk"
              element={<VerifyPage verification={verification} forcedMode="BULK" />}
            />
            <Route path="/guide" element={<GuidePage />} />
            <Route path="/about" element={<GuidePage />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>

        <footer className="app-footer">
          <div className="footer-inner">
            <div className="footer-brand-line">
              <strong>CIN &amp; LLPIN Checker</strong> — Company and LLP verification for business,
              legal, and financial due diligence.
            </div>
            <div className="footer-links-row">
              <Link to="/" className="footer-link">
                Verify Identifier
              </Link>
              <Link to="/bulk" className="footer-link">
                Bulk Verify
              </Link>
              <Link to="/guide" className="footer-link">
                Format Guide
              </Link>
            </div>
            <p className="footer-disclaimer">
              Disclaimer: Company records are retrieved via the official{' '}
              <code>data.gov.in</code> RoC Company Master Data API (historical coverage baseline
              through 3 November 2023) and LLP details reflect available MCA master data. Always
              confirm current statutory filings directly on the Ministry of Corporate Affairs (MCA)
              portal before legal or financial reliance.
            </p>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
}
