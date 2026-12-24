// OnO Creators' public site (/ono-in): brands find creators here. Its own small app, apart from the CRM (src/).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import OnoIn from './onoin/OnoIn.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/ono-in/*" element={<OnoIn />} />
        <Route path="*" element={<Navigate to="/ono-in" replace />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
