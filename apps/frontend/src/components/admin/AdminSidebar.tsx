import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import logo from '../../assets/LogoPrincipal.svg';
import profileIcon from '../../assets/icons/user-menu.svg';
import dashboardIcon from '../../assets/icons/Menu/Dashboard.svg';
import usersIcon from '../../assets/icons/Menu/Users.svg';
import historyIcon from '../../assets/icons/Menu/Historial.svg';
import settingsIcon from '../../assets/icons/Menu/Configuration.svg';
import logoutIcon from '../../assets/icons/log out.svg';
import './AdminSidebar.css';

interface AdminSidebarProps {
  open: boolean;
  onClose: () => void;
  displayName: string;
  onLogout: () => void;
  loggingOut: boolean;
}

export function AdminSidebar({ open, onClose, displayName, onLogout, loggingOut }: AdminSidebarProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!open) {
      if (element.open) {
        element.close();
        document.getElementById('admin-menu-toggle')?.focus();
      }
      return;
    }
    const media = window.matchMedia('(min-width: 1024px)');
    const syncDialog = () => {
      if (element.open) element.close();
      if (open) {
        if (media.matches) element.show();
        else element.showModal();
      }
    };
    syncDialog();
    media.addEventListener('change', syncDialog);
    return () => media.removeEventListener('change', syncDialog);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  }, [open, onClose]);

  return (
    <dialog ref={dialog} id="admin-sidebar" className="admin-sidebar" aria-label="Menú de administración"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className="admin-sidebar-top">
        <button type="button" className="admin-sidebar-close" onClick={onClose}>Cerrar menú</button>
        <Link className="admin-sidebar-brand" to="/" aria-label="ON TIME, inicio" onClick={onClose}>
          <span><img src={logo} alt="ON TIME" /></span>
        </Link>
        <div className="admin-sidebar-profile">
          <img src={profileIcon} alt="" />
          <div><strong>Administrador General</strong><p>{displayName}</p></div>
        </div>
        <nav className="admin-sidebar-nav" aria-label="Navegación de administración">
          <Link to="/" aria-current="page" onClick={onClose}><img src={dashboardIcon} alt="" />Dashboard</Link>
          <Link to="/admin/users"><img src={usersIcon} alt="" />Usuarios</Link>
          <button type="button" disabled><img src={historyIcon} alt="" /><span>Historial de asistencia</span></button>
          <button type="button" disabled><img src={settingsIcon} alt="" /><span>Configuración</span></button>
        </nav>
      </div>
      <button className="admin-sidebar-logout" type="button" onClick={onLogout} disabled={loggingOut}>
        <img src={logoutIcon} alt="" />{loggingOut ? 'Cerrando…' : 'Cerrar sesión'}
      </button>
    </dialog>
  );
}
