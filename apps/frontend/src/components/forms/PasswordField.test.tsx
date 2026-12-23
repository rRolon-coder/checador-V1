import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PasswordField } from './PasswordField';

afterEach(cleanup);

function renderPassword(onChange = vi.fn()) {
  render(<PasswordField id="password" label="Contraseña" value="Secreta-123" onChange={onChange} autoComplete="new-password" required />);
  return onChange;
}

describe('PasswordField', () => {
  it('inicia enmascarado y conserva el valor introducido', () => {
    renderPassword();
    const input = screen.getByLabelText('Contraseña');
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveValue('Secreta-123');
    expect(screen.getByRole('button', { name: 'Mostrar contraseña' })).toHaveAttribute('type', 'button');
  });

  it('muestra y oculta el valor sin enviarlo ni modificarlo', () => {
    const onChange = renderPassword();
    const input = screen.getByLabelText('Contraseña');
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Ocultar contraseña' })).toBeInTheDocument();
    expect(input).toHaveValue('Secreta-123');
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(input).toHaveAttribute('type', 'password');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('mantiene el campo deshabilitado y el control de visibilidad no altera el valor', () => {
    render(<PasswordField id="password" label="Contraseña" value="abc" onChange={vi.fn()} autoComplete="current-password" disabled />);
    expect(screen.getByLabelText('Contraseña')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mostrar contraseña' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(screen.getByLabelText('Contraseña')).toHaveValue('abc');
  });
});
