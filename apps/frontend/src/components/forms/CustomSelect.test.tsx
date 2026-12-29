import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomSelect, type CustomSelectOption } from './CustomSelect';

afterEach(() => {
  cleanup();
});

const options: CustomSelectOption[] = [
  { value: '', label: 'Selecciona una opción' },
  { value: 'one', label: 'Primera opción' },
  { value: 'disabled', label: 'Opción no disponible', disabled: true },
  { value: 'two', label: 'Segunda opción' },
];

function SelectHarness({ initialValue = '' }: { initialValue?: string }) {
  const [value, setValue] = useState(initialValue);
  return <CustomSelect aria-label="Estado" value={value} options={options} onChange={setValue} />;
}

describe('CustomSelect', () => {
  it('expone el placeholder, roles y estados ARIA al abrirse', () => {
    render(<SelectHarness />);
    const select = screen.getByRole('combobox', { name: 'Estado' });
    expect(select).toHaveTextContent('Selecciona una opción');
    expect(select).toHaveAttribute('aria-haspopup', 'listbox');
    expect(select).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(select);
    expect(select).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('listbox', { name: 'Estado' })).toBeInTheDocument();
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  it('selecciona una opción y actualiza el valor controlado', () => {
    render(<SelectHarness />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Estado' }));
    fireEvent.click(screen.getByRole('option', { name: 'Primera opción' }));
    expect(screen.getByRole('combobox', { name: 'Estado' })).toHaveTextContent('Primera opción');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('ignora opciones deshabilitadas y no cambia al cerrar sin seleccionar', () => {
    const onChange = vi.fn();
    render(<CustomSelect aria-label="Estado" value="one" options={options} onChange={onChange} />);
    const select = screen.getByRole('combobox', { name: 'Estado' });
    fireEvent.click(select);
    fireEvent.click(screen.getByRole('option', { name: 'Opción no disponible' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(select);
    expect(select).toHaveTextContent('Primera opción');
  });

  it('navega con flechas y confirma con Enter, omitiendo opciones deshabilitadas', () => {
    render(<SelectHarness />);
    const select = screen.getByRole('combobox', { name: 'Estado' });
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    expect(select).toHaveAttribute('aria-expanded', 'true');
    const placeholder = screen.getByRole('option', { name: 'Selecciona una opción' });
    expect(select).toHaveAttribute('aria-activedescendant', placeholder.id);
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    const first = screen.getByRole('option', { name: 'Primera opción' });
    expect(select).toHaveAttribute('aria-activedescendant', first.id);
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    const highlighted = screen.getByRole('option', { name: 'Segunda opción' });
    expect(screen.getByRole('option', { name: 'Opción no disponible' })).toHaveAttribute('aria-disabled', 'true');
    expect(select).toHaveAttribute('aria-activedescendant', highlighted.id);
    fireEvent.keyDown(select, { key: 'Enter' });
    expect(select).toHaveTextContent('Segunda opción');
    expect(select).toHaveAttribute('aria-expanded', 'false');
  });

  it('cierra con Escape y al pulsar fuera sin modificar la selección', () => {
    render(<SelectHarness initialValue="one" />);
    const select = screen.getByRole('combobox', { name: 'Estado' });
    fireEvent.click(select);
    fireEvent.keyDown(select, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.click(select);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(select).toHaveTextContent('Primera opción');
  });

  it('permanece cerrado y no interactúa cuando está deshabilitado', () => {
    render(<CustomSelect aria-label="Estado" value="" options={options} disabled onChange={vi.fn()} />);
    const select = screen.getByRole('combobox', { name: 'Estado' });
    expect(select).toBeDisabled();
    fireEvent.click(select);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('abre hacia arriba cuando no hay altura suficiente debajo del control', () => {
    const originalInnerHeight = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 300 });
    render(<SelectHarness />);
    const select = screen.getByRole('combobox', { name: 'Estado' });
    vi.spyOn(select, 'getBoundingClientRect').mockReturnValue({
      top: 240, bottom: 278, left: 10, right: 110, width: 100, height: 38,
      x: 10, y: 240, toJSON: () => ({}),
    });

    fireEvent.click(select);

    const menu = screen.getByRole('listbox');
    expect(menu).toHaveStyle({ top: '12px', maxHeight: '228px' });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
  });
});
