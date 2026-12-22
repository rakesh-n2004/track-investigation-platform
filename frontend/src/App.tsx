import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider, useApp } from './app/AppContext';
import { AppLayout } from './app/AppLayout';
import { LoginPage } from './features/auth/LoginPage';
import { OverviewPage } from './features/overview/OverviewPage';
import { MissingPersonsPage } from './features/missing-persons/MissingPersonsPage';
import { CctvHistoricalPage } from './features/cctv-historical/CctvHistoricalPage';
import { LiveMonitoringPage } from './features/live-monitoring/LiveMonitoringPage';
import { FacialIntelligencePage } from './features/facial-intelligence/FacialIntelligencePage';
import { AiMatchingPage } from './features/ai-matching/AiMatchingPage';
import { GeoIntelligencePage } from './features/geo-intelligence/GeoIntelligencePage';
import { AlertsPage } from './features/alerts/AlertsPage';
import { CasesPage } from './features/cases/CasesPage';
import { EvidencePage } from './features/evidence/EvidencePage';
import { ReportsPage } from './features/reports/ReportsPage';
import { SettingsPage } from './features/settings/SettingsPage';

const ProtectedShell: React.FC = () => {
  const { isAuthenticated } = useApp();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <AppLayout />;
};

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/missing-persons" element={<MissingPersonsPage />} />
            <Route path="/cctv-intelligence" element={<CctvHistoricalPage />} />
            <Route path="/live-monitoring" element={<LiveMonitoringPage />} />
            <Route path="/facial-intelligence" element={<FacialIntelligencePage />} />
            <Route path="/ai-matching" element={<AiMatchingPage />} />
            <Route path="/geographical-intelligence" element={<GeoIntelligencePage />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/cases" element={<CasesPage />} />
            <Route path="/evidence" element={<EvidencePage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppProvider>
  );
}