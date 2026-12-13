import { useState } from 'react';
import cleanIcon from '../assets/icons/streamline-sharp_clean-broom-wipe-solid.svg';
import filterIcon from '../assets/icons/clarity_filter-solid.svg';
import calendarIcon from '../assets/icons/calendar-days.svg';
import rangeSeparator from '../assets/icons/date-range-separator.svg';
import chevronIcon from '../assets/icons/chevron-down.svg';
import './AttendanceHistoryPage.css';

// Attendance endpoints and movement schemas are not yet public contracts.
// Keep the design's controls without inventing records or movement values.
export function AttendanceHistoryPage() {
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  return <section className="attendance-history" aria-labelledby="attendance-history-title">
    <div className="attendance-history-heading">
      <h1 id="attendance-history-title">Historial de asistencia</h1>
      <div className="attendance-history-actions">
        <button type="button" className="attendance-history-clear" onClick={() => { setStartDate(''); setEndDate(''); }}>
          <img src={cleanIcon} alt="" />Limpiar filtros
        </button>
        <button type="button" className="attendance-history-apply" disabled aria-describedby="attendance-history-availability">
          <img src={filterIcon} alt="" />Aplicar filtros
        </button>
      </div>
    </div>
    <div className="attendance-history-filters" role="group" aria-label="Filtros del historial" aria-describedby="attendance-history-availability">
      <select aria-label="Trabajador" disabled defaultValue="">
        <option value="">Todos los trabajadores</option>
      </select>
      <select aria-label="Tipo de movimiento" disabled defaultValue="">
        <option value="">Tipo de movimiento</option>
      </select>
      <div className="attendance-history-dates">
        <label className="attendance-history-date">
          <span><img src={calendarIcon} alt="" />Fecha inicial</span>
          <span className="attendance-history-date-value">
            <span aria-hidden="true">{startDate ? startDate.split('-').reverse().join('/') : 'dd/mm/aa'}</span>
            <img src={chevronIcon} alt="" />
            <input type="date" aria-label="Fecha inicial" value={startDate} max={endDate || undefined}
              onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => setStartDate(event.target.value)} />
          </span>
        </label>
        <img className="attendance-history-range" src={rangeSeparator} alt="" />
        <label className="attendance-history-date">
          <span><img src={calendarIcon} alt="" />Fecha final</span>
          <span className="attendance-history-date-value">
            <span aria-hidden="true">{endDate ? endDate.split('-').reverse().join('/') : 'dd/mm/aa'}</span>
            <img src={chevronIcon} alt="" />
            <input type="date" aria-label="Fecha final" value={endDate} min={startDate || undefined}
              onClick={(event) => event.currentTarget.showPicker?.()} onChange={(event) => setEndDate(event.target.value)} />
          </span>
        </label>
      </div>
    </div>
    <div className="attendance-history-results">
      <div className="attendance-history-scroll" role="region" aria-label="Tabla de historial de asistencia" tabIndex={0}>
        <table className="attendance-history-table">
          <caption className="attendance-history-sr-only">Registros de asistencia</caption>
          <colgroup><col className="attendance-history-number" /><col className="attendance-history-name" />
            <col className="attendance-history-movement" /><col /><col /><col /><col /></colgroup>
          <thead><tr>{['Número', 'Nombre completo', 'Movimiento', 'Fecha', 'Hora', 'Plataforma', 'Motivo'].map((title) =>
            <th key={title} scope="col">{title}</th>)}</tr></thead>
          <tbody />
        </table>
      </div>
      <p id="attendance-history-availability" className="attendance-history-empty" role="status">
        El historial de asistencia estará disponible próximamente. Aún no es posible consultar registros ni aplicar filtros.
      </p>
    </div>
  </section>;
}
