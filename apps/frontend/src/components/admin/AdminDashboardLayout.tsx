import { useMutation } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';

import { logout } from '../../api/auth';
import { ApiClientError } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { AdminHeader } from './AdminHeader';
import { AdminSidebar } from './AdminSidebar';
import './AdminDashboardLayout.css';

export function AdminDashboardLayout({ children }: { children: ReactNode }) {
  const auth = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const mutation = useMutation({
    mutationFn: () => logout(auth.session!.csrfToken),
    onSuccess: () => {
      auth.setSession(null);
      navigate('/login', { replace: true });
    },
  });
  const closeMenu = () => {
    setMenuOpen(false);
  };

  return (
    <div className="admin-dashboard" data-menu-open={menuOpen}>
      <AdminHeader menuOpen={menuOpen} onToggleMenu={() => setMenuOpen(!menuOpen)}
        onLogout={() => mutation.mutate()} loggingOut={mutation.isPending} />
      <AdminSidebar open={menuOpen} onClose={closeMenu}
        displayName={auth.session?.user.displayName ?? ''}
        onLogout={() => mutation.mutate()} loggingOut={mutation.isPending} />
      <main className="admin-dashboard-content">
        {mutation.isError ? <p className="admin-dashboard-error" role="alert">
          {mutation.error instanceof ApiClientError ? mutation.error.message : 'No fue posible cerrar sesión. Intenta nuevamente.'}
        </p> : null}
        {children}
      </main>
    </div>
  );
}
