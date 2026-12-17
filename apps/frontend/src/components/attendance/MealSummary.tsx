import type { MealPresentation } from '../../presentation/attendance';
import { mealIncidentLabel, unknownOrMinutes } from '../../presentation/attendance';

function time(value: string | null, timeZone: string): string {
  if (!value) return 'Desconocida';
  return new Intl.DateTimeFormat('es-MX', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value));
}

export function MealSummary({ meal, timeZone, title = 'Comida' }: { meal: MealPresentation | null | undefined; timeZone: string; title?: string }) {
  if (!meal) return null;
  return <section className="meal-summary" aria-label={title}>
    <h3>{title}</h3>
    <dl>
      <div><dt>Inicio de comida</dt><dd>{time(meal.startedAt, timeZone)}</dd></div>
      <div><dt>Regreso de comida</dt><dd>{time(meal.returnedAt, timeZone)}</dd></div>
      <div><dt>Tiempo bruto de jornada</dt><dd>{unknownOrMinutes(meal.grossMinutes)}</dd></div>
      <div><dt>Tiempo real de comida</dt><dd>{unknownOrMinutes(meal.actualMinutes)}</dd></div>
      <div><dt>Tiempo descontable de comida</dt><dd>{unknownOrMinutes(meal.deductibleMinutes)}</dd></div>
      <div><dt>Tiempo de permisos</dt><dd>{unknownOrMinutes(meal.permissionMinutes)}</dd></div>
      <div><dt>Tiempo neto de jornada</dt><dd>{unknownOrMinutes(meal.netMinutes)}</dd></div>
    </dl>
    {meal.incidents.length ? <div className="meal-summary-incidents"><strong>Incidencias de comida</strong><ul>{meal.incidents.map(incident => <li key={incident}>{mealIncidentLabel(incident)}</li>)}</ul></div> : null}
  </section>;
}
