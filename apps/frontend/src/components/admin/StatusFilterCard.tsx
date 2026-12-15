import './StatusFilterCard.css';

interface StatusFilterCardProps {
  label: string;
  count?: number | undefined;
  icon: string;
  selectedIcon?: string;
  selected: boolean;
  onSelect: () => void;
}

export function StatusFilterCard({ label, icon, selectedIcon, selected, onSelect, count }: StatusFilterCardProps) {
  return (
    <button className="admin-status-filter dashboard-button dashboard-button--filter" type="button" aria-pressed={selected}
      aria-label={`${label}: ${count ?? 'cantidad no disponible'}`} onClick={onSelect}>
      <span className="admin-status-count" aria-hidden="true">{count ?? '—'}</span>
      <span className="admin-status-label">
        <img src={selected && selectedIcon ? selectedIcon : icon} alt="" />
        <span>{label}</span>
      </span>
    </button>
  );
}
