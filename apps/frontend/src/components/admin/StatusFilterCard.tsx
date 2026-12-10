import './StatusFilterCard.css';

interface StatusFilterCardProps {
  label: string;
  icon: string;
  selectedIcon?: string;
  selected: boolean;
  onSelect: () => void;
}

export function StatusFilterCard({ label, icon, selectedIcon, selected, onSelect }: StatusFilterCardProps) {
  return (
    <button className="admin-status-filter" type="button" aria-pressed={selected}
      aria-label={`${label}: cantidad no disponible`} onClick={onSelect}>
      <span className="admin-status-count" aria-hidden="true">—</span>
      <span className="admin-status-label">
        <img src={selected && selectedIcon ? selectedIcon : icon} alt="" />
        <span>{label}</span>
      </span>
    </button>
  );
}
