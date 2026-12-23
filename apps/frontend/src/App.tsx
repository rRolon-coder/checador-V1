import type { Role } from '@checador/contracts';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useNavigate,
  useLocation,
} from 'react-router-dom';

import { logout } from './api/auth';
import { removeLocalPushSubscription } from './api/push';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { EmployeeLayout, EmployeeStatusPage, EmployeeHistoryPage } from './pages/EmployeePage';
import { HomePage } from './pages/HomePage';
import { AuditorPage } from './pages/AuditorPage';
import { LoginPage } from './pages/LoginPage';
import { AccessDeniedPage, SessionExpiredPage } from './pages/StatusPages';
import { UserManagementPage } from './pages/UserManagementPage';
import { SettingsPage } from './pages/SettingsPage';
import { AttendanceHistoryPage } from './pages/AttendanceHistoryPage';
import { AdminDashboardLayout } from './components/admin/AdminDashboardLayout';
import { ReportsPage } from './pages/ReportsPage';
import logo from './assets/LogoPrincipal.svg';
import './pages/StatusPages.css';
import { PwaInstallPrompt } from './components/pwa/PwaInstallPrompt';
import { registerServiceWorker } from './pwa/registerServiceWorker';

function LoadingPage() {
  return (
    <main className="on-time-status-page">
      <section className="on-time-status-card" aria-live="polite">
        <img src={logo} alt="ON TIME" width="227" height="69" />
        <p className="on-time-status-code">ON TIME</p>
        <h1>Preparando tu sesión</h1>
        <p role="status">Cargando sesión…</p>
      </section>
    </main>
  );
}

function PublicRoute({ children }: { children: ReactNode }) {
  const auth = useAuth();
  if (auth.isLoading) return <LoadingPage />;
  return children;
}

function ProtectedRoute({
  children,
  allowPasswordChange = false,
  roles,
}: {
  children: ReactNode;
  allowPasswordChange?: boolean;
  roles?: Role[];
}) {
  const auth = useAuth();
  if (auth.isLoading) return <LoadingPage />;
  if (auth.expired) return <Navigate to="/session-expired" replace />;
  if (auth.session === null) return <Navigate to="/login" replace />;
  if (auth.session.user.mustChangePassword && !allowPasswordChange) {
    return <Navigate to="/change-password" replace />;
  }
  if (roles !== undefined && !roles.some(auth.hasRole)) {
    return <Navigate to="/access-denied" replace />;
  }
  return children;
}

function AuthenticatedLayout() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const mutation = useMutation({
    mutationFn: () => logout(auth.session!.csrfToken),
    onSuccess: () => {
      auth.setSession(null);
      void removeLocalPushSubscription().catch(() => undefined);
      navigate('/login', { replace: true });
    },
  });

  if (location.pathname === '/account/password' && auth.hasRole('EMPLOYEE') && !auth.hasRole('ADMIN')) {
    return <EmployeeLayout />;
  }

  if (auth.hasRole('ADMIN') && (location.pathname === '/' || location.pathname === '/admin/users' || location.pathname === '/admin/attendance' || location.pathname === '/admin/reports' || location.pathname === '/admin/settings')) {
    return <AdminDashboardLayout><Outlet /></AdminDashboardLayout>;
  }

  return (
    <div className={`app-shell${location.pathname === '/account/password' ? ' change-password-shell' : ''}`}>
      <header className="topbar">
        <Link className="brand" to="/">
          Checador
        </Link>
        <nav aria-label="Navegación principal">
          <Link to="/">Inicio</Link>
          {auth.hasRole('ADMIN') ? <Link to="/admin/users">Cuentas</Link> : null}
          <Link to="/account/password">Contraseña</Link>
        </nav>
        <div className="account-menu">
          <span>{auth.session?.user.displayName}</span>
          <button
            className="secondary"
            type="button"
            onClick={() => mutation.mutate()}
          >
            Cerrar sesión
          </button>
        </div>
      </header>
      <main className="app-content">
        <Outlet />
      </main>
    </div>
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <PublicRoute>
            <LoginPage />
          </PublicRoute>
        }
      />
      <Route path="/session-expired" element={<SessionExpiredPage />} />
      <Route path="/access-denied" element={<AccessDeniedPage />} />
      <Route path="/auditor" element={<ProtectedRoute roles={['AUDITOR']}><AuditorPage /></ProtectedRoute>} />
      <Route path="/employee" element={<ProtectedRoute roles={['EMPLOYEE']}><EmployeeLayout /></ProtectedRoute>}>
        <Route index element={<EmployeeStatusPage />} />
        <Route path="history" element={<EmployeeHistoryPage />} />
      </Route>
      <Route
        path="/change-password"
        element={
          <ProtectedRoute allowPasswordChange>
            <ChangePasswordPage />
          </ProtectedRoute>
        }
      />
      <Route
        element={
          <ProtectedRoute>
            <AuthenticatedLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="admin/settings" element={<ProtectedRoute roles={['ADMIN']}><SettingsPage /></ProtectedRoute>} />
        <Route path="admin/attendance" element={<ProtectedRoute roles={['ADMIN']}><AttendanceHistoryPage /></ProtectedRoute>} />
        <Route path="admin/reports" element={<ProtectedRoute roles={['ADMIN']}><ReportsPage /></ProtectedRoute>} />
        <Route path="account/password" element={<ChangePasswordPage />} />
        <Route
          path="admin/users"
          element={
            <ProtectedRoute roles={['ADMIN']}>
              <UserManagementPage />
            </ProtectedRoute>
          }
        />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function App() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  useEffect(() => registerServiceWorker(() => setUpdateAvailable(true)), []);
  const updateApplication = () => {
    const onControllerChange = () => window.location.reload();
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange, { once: true });
    navigator.serviceWorker.controller?.postMessage({ type: 'SKIP_WAITING' });
  };
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <PwaInstallPrompt updateAvailable={updateAvailable} onUpdate={updateApplication} />
      </AuthProvider>
    </BrowserRouter>
  );
}
