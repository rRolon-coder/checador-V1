import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { evidenceKeys, extractEvidence, extractionForDates, getEvidenceExports } from '../api/evidence';
import type { Extraction } from '@checador/contracts';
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
  const inFlight = useRef(false);
  const [receiving, setReceiving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const queryClient = useQueryClient();
  const history = useQuery({ queryKey: evidenceKeys.exports(historyPage), queryFn: () => getEvidenceExports(historyPage), enabled: historyOpen, retry: false });
  const extraction = useMutation({
    mutationFn: (input: Extraction) => extractEvidence(input, session!.csrfToken, () => setReceiving(true)),
    retry: false, gcTime: 0,
    onSettled: () => { inFlight.current = false; setReceiving(false); void queryClient.invalidateQueries({ queryKey: evidenceKeys.all }); },
  });
  const submit = () => {
    if (inFlight.current) return;
    setValidationError(null); extraction.reset();
    let input: Extraction;
    try { input = extractionForDates(startDate, endDate); }
    catch (error) { setValidationError(error instanceof Error ? error.message : 'Revisa las fechas.'); return; }
    inFlight.current = true;
    extraction.mutate(input);
  };
  const changeDate = (setter: (value: string) => void, value: string) => {
    setter(value); setValidationError(null); extraction.reset();
  };
  const signOut = useMutation({
    mutationFn: () => logout(session!.csrfToken),
    onSuccess: () => setSession(null),
  });

  return <div className="admin-dashboard auditor-page">
    <header className="auditor-header">
      <img src={logo} alt="ON TIME" />
      <p>Panel de auditoría</p>
      <button type="button" onClick={() => signOut.mutate()} disabled={signOut.isPending || extraction.isPending}>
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
              disabled={extraction.isPending || signOut.isPending} onChange={(event) => changeDate(field.onChange, event.target.value)} />
          </span>
        </label>)}
      </div>
      <p id="auditor-scope" className="auditor-feedback">Las fechas limitan únicamente el reporte de asistencia, según la fecha laboral de la instalación. Selecciona ambas o ninguna. Sin fechas, se incluye todo el historial disponible hasta hoy. El ZIP contiene la cadena completa y puede incluir datos de terceros, teléfonos y ubicaciones, incluso fuera del periodo elegido.</p>
      <button className="auditor-extract" type="button" onClick={submit} disabled={extraction.isPending || signOut.isPending} aria-describedby="auditor-scope" aria-busy={extraction.isPending}>
        {extraction.isPending ? receiving ? 'Recibiendo archivo…' : 'Preparando extracción…' : 'Extraer datos'}<img src={downloadIcon} alt="" />
      </button>
      {extraction.isPending ? <p className="auditor-feedback" role="status">{receiving ? 'Descargando el archivo generado…' : 'El servidor está preparando el paquete de evidencia…'}</p> : null}
      {extraction.isSuccess ? <p className="auditor-feedback" role="status">Archivo recibido. Se solicitó al navegador guardar la descarga; comprueba su lista de descargas.</p> : null}
      {validationError || extraction.isError ? <p className="auditor-error" role="alert">{validationError ?? (extraction.error instanceof ApiClientError ? extraction.error.message : 'No fue posible recibir el archivo de evidencia. Revisa la conexión e intenta nuevamente.')}</p> : null}
      {signOut.isError ? <p className="auditor-error" role="alert">{signOut.error instanceof ApiClientError
        ? signOut.error.message : 'No fue posible cerrar sesión. Intenta nuevamente.'}</p> : null}
      <details className="auditor-history" open={historyOpen} onToggle={event => setHistoryOpen(event.currentTarget.open)}>
        <summary>Historial de extracciones</summary>
        {historyOpen && history.isPending ? <p className="auditor-feedback" role="status">Cargando historial…</p> : null}
        {historyOpen && history.isError ? <p className="auditor-error" role="alert">{history.error instanceof ApiClientError ? history.error.message : 'No fue posible consultar el historial de extracciones.'} <button type="button" onClick={() => void history.refetch()}>Reintentar</button></p> : null}
        {historyOpen && history.data && history.data.items.length === 0 ? <p className="auditor-feedback" role="status">No hay extracciones registradas.</p> : null}
        {history.data ? <>
          <div className="auditor-history-list">{history.data.items.map(item => {
            const report = item.filters.report;
            return <details className="auditor-history-item" key={item.id}><summary><span>{item.status === 'GENERATED' ? 'Generada' : 'Fallida'}</span><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('es-MX', { timeZone: 'UTC' })} UTC</time></summary><dl><div><dt>Identificador</dt><dd>{item.id}</dd></div><div><dt>Periodo solicitado</dt><dd>{report ? `${report.from} a ${report.to}` : 'Todo el historial disponible'}</dd></div><div><dt>Responsable</dt><dd>{item.auditorId}</dd></div><div><dt>Estado</dt><dd>{item.status === 'GENERATED' ? 'Generada' : 'Fallida'}</dd></div>{item.packageHash ? <div><dt>Hash del paquete</dt><dd className="auditor-history-integrity">{item.packageHash}</dd></div> : null}</dl></details>;
          })}</div>
          {history.data.total > history.data.pageSize ? <nav className="auditor-history-pagination" aria-label="Paginación del historial de extracciones"><button type="button" aria-label="Página anterior" disabled={historyPage <= 1 || history.isFetching} onClick={() => setHistoryPage(page => page - 1)}>←</button><span>Página {history.data.page} de {Math.ceil(history.data.total / history.data.pageSize)}</span><button type="button" aria-label="Página siguiente" disabled={historyPage >= Math.ceil(history.data.total / history.data.pageSize) || history.isFetching} onClick={() => setHistoryPage(page => page + 1)}>→</button></nav> : null}
        </> : null}
      </details>
    </main>
  </div>;
}
