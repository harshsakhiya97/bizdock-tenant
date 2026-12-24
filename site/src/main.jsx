// OnO Creators' public site (/ono-in): brands find creators here. Its own small app, apart from the CRM (src/).
import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { OI } from './onoin/data.js';
import OnoIn from './onoin/OnoIn.jsx';
import './styles.css';

// discovery.onocreators.com serves the site at its root: old /ono-in/... links go to the same page there
function DropOnoIn() {
  const l = useLocation();
  return <Navigate to={`${l.pathname.replace(/^\/ono-in/, '') || '/'}${l.search}`} replace />;
}
// the team's old address /admin: the CRM
function ToCrm() {
  window.location.replace('https://pride.viralsakhiya.com/ono-in/admin/');
  return null;
}

// Listening with a PIN, in its own file: the other pages stay light
const Social = lazy(() => import('./social/Social.jsx'));
const social = <Suspense fallback={null}><Social /></Suspense>;

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      {OI === '' ? (
        <Routes>
          <Route path="/admin/*" element={<ToCrm />} />
          <Route path="/ono-social" element={social} />
          <Route path="/ono-in/*" element={<DropOnoIn />} />
          <Route path="/*" element={<OnoIn />} />
        </Routes>
      ) : (
        <Routes>
          <Route path="/ono-in/ono-social" element={social} />
          <Route path="/ono-in/*" element={<OnoIn />} />
          <Route path="*" element={<Navigate to="/ono-in" replace />} />
        </Routes>
      )}
    </BrowserRouter>
  </StrictMode>,
);
