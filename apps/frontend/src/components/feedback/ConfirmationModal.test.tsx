import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmationModal } from './ConfirmationModal';

afterEach(cleanup);

const props = { title: 'Confirmar cambio', message: 'La acción quedará registrada.', confirmLabel: 'Confirmar' };

describe('ConfirmationModal', () => {
  it('no renderiza contenido cuando está cerrado', () => {
    render(<ConfirmationModal open={false} {...props} onCancel={vi.fn()} onConfirm={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('expone un diálogo accesible y ejecuta confirmar o cancelar', () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(<ConfirmationModal open {...props} onCancel={onCancel} onConfirm={onConfirm} />);
    const dialog = screen.getByRole('dialog', { name: 'Confirmar cambio' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByText('La acción quedará registrada.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('cancela con Escape cuando no está procesando', () => {
    const onCancel = vi.fn();
    render(<ConfirmationModal open {...props} onCancel={onCancel} onConfirm={vi.fn()} />);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('deshabilita acciones y no cancela mediante Escape durante el procesamiento', () => {
    const onCancel = vi.fn();
    render(<ConfirmationModal open busy {...props} onCancel={onCancel} onConfirm={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Procesando…' })).toBeDisabled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
