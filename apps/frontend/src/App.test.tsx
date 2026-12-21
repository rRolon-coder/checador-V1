import '@testing-library/jest-dom/vitest';

import { fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from './App';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('App', () => {
  it('muestra el inicio de sesión cuando no existe una sesión activa', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'AUTH_REQUIRED',
          message: 'Debes iniciar sesión.',
          requestId: 'test-request',
        }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole('heading', { name: 'Inicia sesión' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'ON TIME' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Comenzar' })).toBeInTheDocument();
    const password = screen.getByLabelText('Contraseña');
    fireEvent.change(password, { target: { value: 'contraseña de prueba' } });
    password.focus();
    expect(password).toHaveAttribute('type', 'password');
    const hiddenPasswordIcon = screen.getByRole('button', { name: 'Mostrar contraseña' }).querySelector('img');
    expect(hiddenPasswordIcon).not.toBeNull();
    const hiddenPasswordIconSrc = hiddenPasswordIcon?.getAttribute('src');
    const showButton = screen.getByRole('button', { name: 'Mostrar contraseña' });
    fireEvent.mouseDown(showButton);
    fireEvent.click(showButton);
    expect(password).toHaveAttribute('type', 'text');
    expect(password).toHaveValue('contraseña de prueba');
    expect(password).toHaveFocus();
    const visiblePasswordIcon = screen.getByRole('button', { name: 'Ocultar contraseña' }).querySelector('img');
    expect(visiblePasswordIcon).not.toBeNull();
    expect(visiblePasswordIcon?.getAttribute('src')).not.toBe(hiddenPasswordIconSrc);
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(password).toHaveAttribute('type', 'password');
    expect(password).toHaveValue('contraseña de prueba');
  });
});
