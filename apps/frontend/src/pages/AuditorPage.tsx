import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { logout } from '../api/auth';
import { ApiClientError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import logo from '../assets/LogoCompact.svg';
import logoutIcon from '../assets/icons/log out.svg';
import calendarIcon from '../assets/icons/calendar-days.svg';
import chevronIcon from '../assets/icons/chevron-down.svg';
import downloadIcon from '../assets/icons/file-download.svg';
import '../components/admin/AdminDashboardLayout.css';
import './AuditorPage.css';

export function AuditorPage() {
  const { session, setSession } = useAuth();
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const signOut = useMutation({
    mutationFn: () => logout(session!.csrfToken),
    onSuccess: () => setSession(null),
  });

  return <div className="admin-dashboard auditor-page">
    <header className="auditor-header">
      <img src={logo} alt="ON TIME" />
      <p>Panel de auditoría</p>
      <button type="button" onClick={() => signOut.mutate()} disabled={signOut.isPending}>
        {signOut.isPending ? 'Cerrando…' : 'Cerrar sesión'}<img src={logoutIcon} alt="" />
      </button>
    </header>
    <main className="auditor-content">
      <h1>Datos para auditoría</h1>
      <p className="auditor-instructions">Selecciona las fechas límites si es necesario</p>
      <div className="auditor-dates" role="group" aria-label="Fechas para extracción">
        {[
          { label: 'Fecha inicial', value: startDate, onChange: setStartDate, max: endDate || undefined, min: undefined },
          { label: 'Fecha final', value: endDate, onChange: setEndDate, min: startDate || undefined, max: undefined },
        ].map((field) => <label className="auditor-date" key={field.label}>
          <span className="auditor-date-label"><img src={calendarIcon} alt="" />{field.label}</span>
          <span className="auditor-date-value">
            <span aria-hidden="true">{field.value ? field.value.split('-').reverse().join('/') : 'dd/mm/aa'}</span>
            <img src={chevronIcon} alt="" />
            <input type="date" aria-label={field.label} value={field.value} min={field.min} max={field.max}
              onClick={(event) => event.currentTarget.showPicker?.()}
              onChange={(event) => field.onChange(event.target.value)} />
          </span>
        </label>)}
      </div>
      <button className="auditor-extract" type="button" disabled aria-describedby="auditor-availability">
        Extraer datos<img src={downloadIcon} alt="" />
      </button>
      <p id="auditor-availability" className="auditor-feedback" role="status">La extracción de datos estará disponible próximamente.</p>
      {signOut.isError ? <p className="auditor-error" role="alert">{signOut.error instanceof ApiClientError
        ? signOut.error.message : 'No fue posible cerrar sesión. Intenta nuevamente.'}</p> : null}
    </main>
  </div>;
}
