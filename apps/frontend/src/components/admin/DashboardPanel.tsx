import { useId, type ReactNode } from 'react';
import chevron from '../../assets/icons/chevron-right.svg';
import './DashboardPanel.css';

export function DashboardPanel({ title, children, variant = 'default', pagination }: {
  title: string;
  pagination?: { page: number; pages: number; onChange: (page: number) => void } | undefined;
  children: ReactNode;
  variant?: 'default' | 'activity';
}) {
  const heading = useId();
  return (
    <section className={`admin-panel admin-panel--${variant}`} aria-labelledby={heading}>
      <div className="admin-panel-heading">
        <h2 id={heading}>{title}</h2>
        <div className="admin-panel-pagination" aria-label={`Paginación de ${title}`}>
          <button type="button" className="dashboard-button dashboard-button--icon" disabled={!pagination || pagination.page <= 1} onClick={() => pagination?.onChange(pagination.page - 1)} aria-label="Página anterior"><img className="admin-chevron-previous" src={chevron} alt="" /></button>
          <span aria-label={pagination ? 'Página actual' : 'Paginación no disponible'}>{pagination ? `${pagination.page} de ${pagination.pages}` : '—'}</span>
          <button type="button" className="dashboard-button dashboard-button--icon" disabled={!pagination || pagination.page >= pagination.pages} onClick={() => pagination?.onChange(pagination.page + 1)} aria-label="Página siguiente"><img src={chevron} alt="" /></button>
        </div>
      </div>
      <div className="admin-panel-body">{children}</div>
    </section>
  );
}
