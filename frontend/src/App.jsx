import { AnimatePresence } from 'framer-motion';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import ToastContainer from './components/ui/ToastContainer';
import ProtectedRoute from './components/ProtectedRoute';
import LoginPage from './pages/LoginPage';
import SignupPage from './pages/SignupPage';
import DashboardPage from './pages/DashboardPage';
import PolicyHoldersPage from './pages/PolicyHoldersPage';
import RecommendationsPage from './pages/RecommendationsPage';
import PolicyRegistrationPage from './pages/PolicyRegistrationPage';
import PremiumPaymentPage from './pages/PremiumPaymentPage';
import PolicySearchPage from './pages/PolicySearchPage';
import ClaimsPage from './pages/ClaimsPage';

function AnimatedRoutes() {
  const location = useLocation();
  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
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
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <ToastContainer />
            <AnimatedRoutes />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
