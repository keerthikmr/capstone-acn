import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import PolicyHoldersPage from './pages/PolicyHoldersPage';
import RecommendationsPage from './pages/RecommendationsPage';
import PolicyRegistrationPage from './pages/PolicyRegistrationPage';
import PremiumPaymentPage from './pages/PremiumPaymentPage';
import PolicySearchPage from './pages/PolicySearchPage';
import ClaimsPage from './pages/ClaimsPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedRoute />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/policy-holders" element={<PolicyHoldersPage />} />
            <Route path="/recommendations" element={<RecommendationsPage />} />
            <Route path="/register-policy" element={<PolicyRegistrationPage />} />
            <Route path="/payments" element={<PremiumPaymentPage />} />
            <Route path="/search" element={<PolicySearchPage />} />
            <Route path="/claims" element={<ClaimsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
