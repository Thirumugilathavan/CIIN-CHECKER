import { BrowserRouter, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import { useValidation } from './hooks/useValidation';
import About from './pages/About';
import Checker from './pages/Checker';
import Datasets from './pages/Datasets';
import Directory from './pages/Directory';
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
            <Route
              path="/"
              element={
                <Home
                  health={validation.health}
                  stats={validation.stats}
                  onRefreshStatus={validation.refreshSystemStatus}
                />
              }
            />
            <Route path="/checker" element={<Checker validation={validation} />} />
            <Route path="/directory" element={<Directory />} />
            <Route
              path="/datasets"
              element={
                <Datasets
                  health={validation.health}
                  onRefreshSystem={validation.refreshSystemStatus}
                />
              }
            />
            <Route path="/about" element={<About />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span>
              <strong>CIN &amp; LLPIN Checker</strong> — Structural validation &amp; PostgreSQL
              dataset verification platform.
            </span>
            <span>
              Note: Imported dataset statistics and format checks do not replace live MCA portal verification.
            </span>
          </div>
        </footer>
      </div>
    </BrowserRouter>
  );
}
