import { useState } from 'react';
import { StatusFilterCard } from '../components/admin/StatusFilterCard';
import { DashboardPanel } from '../components/admin/DashboardPanel';
import activeIcon from '../assets/icons/user-desactivado.svg';
import activeSelectedIcon from '../assets/icons/users-activo.svg';
import workingIcon from '../assets/icons/States/mdi_briefcase-clock-blue.svg';
import permissionIcon from '../assets/icons/States/material-symbols_briefcase-meal-blue.svg';
import outsideIcon from '../assets/icons/States/mdi_briefcase-off-blue.png';
import entriesIcon from '../assets/icons/registered entries.svg';
import departuresIcon from '../assets/icons/departures.svg';
import refreshIcon from '../assets/icons/refresh.svg';
import './AdminDashboardPage.css';

// UI selection only. Operational filters and counts require agreed API contracts.
const filters = [
  { label: 'Activos', icon: activeIcon, selectedIcon: activeSelectedIcon },
  { label: 'En jornada', icon: workingIcon },
  { label: 'Salida temporal', icon: permissionIcon },
  { label: 'Fuera de jornada', icon: outsideIcon },
];

export function AdminDashboardPage() {
  const [selected, setSelected] = useState<string | null>('Activos');
  return (
    <>
      <div className="admin-dashboard-heading">
        <h1>Estado actual de personal</h1>
        <div className="admin-dashboard-refresh">
          <button type="button" disabled aria-describedby="dashboard-availability">
            <img src={refreshIcon} alt="" />Actualizar
          </button>
          <p>Última actualización: no disponible</p>
        </div>
      </div>
      <div className="admin-dashboard-grid">
        <div className="admin-dashboard-personnel">
          <div className="admin-dashboard-filters" role="group" aria-label="Filtrar estado del personal" aria-describedby="dashboard-availability">
            {filters.map((filter) => <StatusFilterCard key={filter.label} {...filter}
              selected={selected === filter.label}
              onSelect={() => setSelected(selected === filter.label ? null : filter.label)} />)}
          </div>
          <DashboardPanel title="Lista de colaboradores">
            <div className="admin-panel-empty" aria-live="polite">
              <p id="dashboard-availability">La consulta del estado del personal estará disponible próximamente.</p>
              <p>{selected ? `Filtro seleccionado: ${selected}.` : 'Sin filtro seleccionado.'} Los datos aún no están disponibles.</p>
            </div>
          </DashboardPanel>
        </div>
        <aside className="admin-dashboard-activity" aria-label="Resumen de movimientos">
          <div className="admin-dashboard-totals">
            <div><span><img src={entriesIcon} alt="" />Entradas registradas hoy</span><span aria-label="Cantidad no disponible">—</span></div>
            <div><span><img src={departuresIcon} alt="" />Salidas definitivas hoy</span><span aria-label="Cantidad no disponible">—</span></div>
          </div>
          <DashboardPanel title="Actividad reciente" variant="activity">
            <div className="admin-panel-empty"><p>Los movimientos recientes estarán disponibles próximamente.</p></div>
          </DashboardPanel>
        </aside>
      </div>
    </>
  );
}
