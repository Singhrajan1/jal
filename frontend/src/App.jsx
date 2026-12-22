import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { SoundProvider } from './context/SoundContext';
import { RealtimeProvider } from './context/RealtimeContext';
import ProtectedRoute from './components/ProtectedRoute';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import AdminDashboard from './pages/AdminDashboard';
import StaffDashboard from './pages/StaffDashboard';
import BuildingsPage from './pages/BuildingsPage';
import BuildingFormPage from './pages/BuildingFormPage';
import BuildingDetailsPage from './pages/BuildingDetailsPage';
import MetersPage from './pages/MetersPage';
import MeterFormPage from './pages/MeterFormPage';
import ReadingsPage from './pages/ReadingsPage';
import AddReadingPage from './pages/AddReadingPage';
import ImportReadingsPage from './pages/ImportReadingsPage';
import AlertsPage from './pages/AlertsPage';
import ConservationScorePage from './pages/ConservationScorePage';
import ReportsPage from './pages/ReportsPage';
import TipsPage from './pages/TipsPage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import LiveMonitorPage from './pages/LiveMonitorPage';
import DistributionMapPage from './pages/DistributionMapPage';
import TanksPage from './pages/TanksPage';
import DevicesPage from './pages/DevicesPage';
import NotFoundPage from './pages/NotFoundPage';
import UnauthorizedPage from './pages/UnauthorizedPage';

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <SoundProvider>
          <AuthProvider>
            <RealtimeProvider>
              <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/unauthorized" element={<UnauthorizedPage />} />

            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/staff/dashboard"
              element={
                <ProtectedRoute allowedRoles={['staff', 'admin']}>
                  <StaffDashboard />
                </ProtectedRoute>
              }
            />

            <Route
              path="/buildings"
              element={
                <ProtectedRoute>
                  <BuildingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/buildings/new"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <BuildingFormPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/buildings/:id/edit"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <BuildingFormPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/buildings/:id"
              element={
                <ProtectedRoute>
                  <BuildingDetailsPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/meters"
              element={
                <ProtectedRoute>
                  <MetersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/meters/new"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <MeterFormPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/meters/:id/edit"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <MeterFormPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/readings"
              element={
                <ProtectedRoute>
                  <ReadingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/readings/new"
              element={
                <ProtectedRoute>
                  <AddReadingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/readings/import"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <ImportReadingsPage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/alerts"
              element={
                <ProtectedRoute>
                  <AlertsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/conservation-score"
              element={
                <ProtectedRoute>
                  <ConservationScorePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute>
                  <ReportsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tips"
              element={
                <ProtectedRoute>
                  <TipsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/users"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <UsersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute>
                  <SettingsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/live-monitor"
              element={
                <ProtectedRoute>
                  <LiveMonitorPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/distribution"
              element={
                <ProtectedRoute>
                  <DistributionMapPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/tanks"
              element={
                <ProtectedRoute>
                  <TanksPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/devices"
              element={
                <ProtectedRoute>
                  <DevicesPage />
                </ProtectedRoute>
              }
            />

            <Route path="/dashboard" element={<Navigate to="/login" replace />} />
            <Route path="*" element={<NotFoundPage />} />
              </Routes>
            </RealtimeProvider>
          </AuthProvider>
        </SoundProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
