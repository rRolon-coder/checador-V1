import { mealSchema } from '@checador/contracts';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { MealSummary } from './MealSummary';

afterEach(cleanup);

const meal = mealSchema.parse({
  scheduled: true,
  scheduledStartAt: '2030-01-15T18:00:00.000Z',
  scheduledEndAt: '2030-01-15T19:00:00.000Z',
  startedAt: '2030-01-15T18:05:00.000Z',
  returnedAt: '2030-01-15T19:20:00.000Z',
  scheduledMinutes: 60,
  returnToleranceMinutes: 10,
  actualMinutes: 75,
  deductibleMinutes: 60,
  lateMinutes: 20,
  excessMinutes: 15,
  grossMinutes: 540,
  permissionMinutes: 0,
  netMinutes: 480,
  incidents: ['MEAL_RETURN_LATE', 'MEAL_RETURN_MISSING'],
});

it('presenta horarios, duraciones e incidencias recibidos del backend', () => {
  render(<MealSummary meal={meal} timeZone="UTC" />);
  const summary = screen.getByRole('region', { name: 'Comida' });
  expect(within(summary).getByText('18:05')).toBeInTheDocument();
  expect(within(summary).getByText('19:20')).toBeInTheDocument();
  expect(within(summary).getByText('540 min')).toBeInTheDocument();
  expect(within(summary).getByText('75 min')).toBeInTheDocument();
  expect(within(summary).getByText('Regreso de comida tardío')).toBeInTheDocument();
  expect(within(summary).getByText('Regreso de comida no registrado')).toBeInTheDocument();
});

it('distingue cero de valores desconocidos sin calcular incidencias', () => {
  render(<MealSummary meal={{ ...meal, actualMinutes: 0, permissionMinutes: 0, netMinutes: null, startedAt: null, returnedAt: null, incidents: [] }} timeZone="UTC" />);
  const summary = screen.getByRole('region', { name: 'Comida' });
  expect(within(summary).getAllByText('0 min')).toHaveLength(2);
  expect(within(summary).getAllByText('Desconocida')).toHaveLength(2);
  expect(within(summary).getByText('Desconocido')).toBeInTheDocument();
  expect(within(summary).queryByText('Incidencias de comida')).not.toBeInTheDocument();
});
