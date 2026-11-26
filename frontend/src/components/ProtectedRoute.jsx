import { useEffect } from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import AppShell from './layout/AppShell';
import { SkeletonCardGrid, SkeletonTable } from './ui/Skeleton';

export default function ProtectedRoute() {
  const { isAuthenticated, loading, sessionExpiredNotice, clearSessionExpiredNotice } = useAuth();
  const toast = useToast();

  useEffect(() => {
    if (sessionExpiredNotice) {
      toast.warning('Your session expired. Please sign in again to continue.', 'Session Expired');
      clearSessionExpiredNotice();
    }
  }, [sessionExpiredNotice, toast, clearSessionExpiredNotice]);

  if (loading) {
    return (
      <div className="main-content" style={{ paddingTop: '3rem' }}>
        <SkeletonCardGrid count={4} />
        <div className="card">
          <SkeletonTable rows={4} columns={5} />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}
