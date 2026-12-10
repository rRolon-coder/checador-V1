import menuIcon from '../../assets/icons/menu-burger.svg';
import logoutIcon from '../../assets/icons/log out.svg';
import './AdminHeader.css';

interface AdminHeaderProps {
  menuOpen: boolean;
  onToggleMenu: () => void;
  onLogout: () => void;
  loggingOut: boolean;
}

export function AdminHeader({ menuOpen, onToggleMenu, onLogout, loggingOut }: AdminHeaderProps) {
  return (
    <header className="admin-header">
      <button id="admin-menu-toggle" className="admin-header-action" type="button"
        aria-expanded={menuOpen} aria-controls="admin-sidebar" onClick={onToggleMenu}>
        <img src={menuIcon} alt="" /> Menú
      </button>
      <p className="admin-header-welcome">Bienvenid@ RRHH</p>
      <button className="admin-header-action" type="button" onClick={onLogout} disabled={loggingOut}>
        <span>{loggingOut ? 'Cerrando…' : 'Cerrar sesión'}</span><img src={logoutIcon} alt="" />
      </button>
    </header>
  );
}
