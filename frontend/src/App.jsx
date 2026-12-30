import { BrowserRouter, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import { useValidation } from './hooks/useValidation';
import About from './pages/About';
import Checker from './pages/Checker';
import Home from './pages/Home';
import NotFound from './pages/NotFound';

export default function App() {
  const validation = useValidation();

  return (
    <BrowserRouter>
      <div className="app-shell">
        <Navbar health={validation.health} />
        <main className="main-content">
          <Routes>
            <Route path="/" element={<Home health={validation.health} stats={validation.stats} />} />
            <Route path="/checker" element={<Checker validation={validation} />} />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span>
              <strong>CIN &amp; LLPIN Checker</strong> — Structural validation &amp; local PostgreSQL
              dataset verification platform.
            </span>
            <span>
              Note: Structural validation does not replace official MCA Master Data verification.
            </span>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
}
