import { useState } from 'react';
import { SchedulesTab } from '../components/settings/SchedulesTab';
import { ZonesTab } from '../components/settings/ZonesTab';
import { GeneralSettingsTab } from '../components/settings/GeneralSettingsTab';
import './UserManagementPage.css';
import './SettingsPage.css';

const tabs = ['Horarios laborales', 'Zonas autorizadas', 'Configuración general'];
export function SettingsPage() {
  const [tab, setTab] = useState(0);
  return <div className="settings-page users-module"><h1>Configuración</h1>
    <div className="settings-tabs" role="tablist" aria-label="Configuración">
      {tabs.map((label, index) => <button type="button" key={label} role="tab" id={`settings-tab-${index}`} aria-selected={tab === index} aria-controls="settings-panel" tabIndex={tab === index ? 0 : -1} onClick={() => setTab(index)} onKeyDown={event => {
        let next: number;
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
        else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        else return;
        event.preventDefault(); setTab(next); document.getElementById(`settings-tab-${next}`)?.focus();
      }}>{label}</button>)}
    </div>
    <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
      {tab === 0 ? <SchedulesTab /> : tab === 1 ? <ZonesTab /> : <GeneralSettingsTab />}
    </div>
  </div>;
}
