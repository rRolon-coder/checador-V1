import { useEffect, useState } from 'react';
import passwordEye from '../../assets/icons/password-eye.svg';
import passwordEyeOff from '../../assets/icons/password-eye-off.svg';

type SensitiveNssFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint: string;
  resetKey: string;
};

export function SensitiveNssField({ id, label, value, onChange, hint, resetKey }: SensitiveNssFieldProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(false);
  }, [resetKey]);

  return <div className="create-user-field create-user-sensitive-field">
    <label htmlFor={id}>{label}</label>
    <div className="create-user-sensitive-input">
      <input id={id} type={visible ? 'text' : 'password'} inputMode="numeric" pattern="[0-9]{11}" maxLength={11}
        autoComplete="off" value={value} onChange={event => onChange(event.target.value.replace(/[^0-9]/g, '').slice(0, 11))} />
      <button type="button" className="create-user-sensitive-toggle" aria-label={visible ? 'Ocultar NSS' : 'Mostrar NSS'} aria-controls={id}
        onClick={() => setVisible(current => !current)}>
        <img src={visible ? passwordEye : passwordEyeOff} alt="" aria-hidden="true" />
      </button>
    </div>
    <span className="create-user-field-hint">{hint}</span>
  </div>;
}
