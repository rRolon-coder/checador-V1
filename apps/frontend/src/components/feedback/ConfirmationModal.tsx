import { useEffect, useRef } from 'react';
import './ConfirmationModal.css';

type ConfirmationModalProps = {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  icon?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

export function ConfirmationModal({ open, title, message, confirmLabel, icon, busy = false, onConfirm, onCancel }: ConfirmationModalProps) {
  const confirmButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (open) confirmButton.current?.focus(); }, [open]);
  useEffect(() => {
    if (!open || busy) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onCancel]);
  if (!open) return null;
  return <div className="on-time-confirm-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onCancel(); }}>
    <section className="on-time-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="on-time-confirm-title" aria-describedby="on-time-confirm-message">
      <div className="on-time-confirm-icon" aria-hidden="true">{icon ?? '!'}</div>
      <h2 id="on-time-confirm-title">{title}</h2>
      <p id="on-time-confirm-message">{message}</p>
      <div className="on-time-confirm-actions"><button type="button" disabled={busy} onClick={onCancel}>Cancelar</button><button ref={confirmButton} type="button" disabled={busy} onClick={onConfirm}>{busy ? 'Procesando…' : confirmLabel}</button></div>
    </section>
  </div>;
}
