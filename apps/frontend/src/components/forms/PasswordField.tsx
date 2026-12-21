import { useState } from 'react';

import passwordEye from '../../assets/icons/password-eye.svg';
import passwordEyeOff from '../../assets/icons/password-eye-off.svg';
import './PasswordField.css';

type PasswordFieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: 'current-password' | 'new-password';
  className?: string;
  minLength?: number;
  maxLength?: number;
  required?: boolean;
  disabled?: boolean;
  describedBy?: string;
};

/**
 * Uses the browser's password control as the source of truth. This keeps
 * cursor movement, selection, password managers and paste behavior intact.
 */
export function PasswordField({
  id, label, value, onChange, autoComplete, className, minLength, maxLength,
  required, disabled, describedBy,
}: PasswordFieldProps) {
  const [visible, setVisible] = useState(false);
  const fieldClass = className ?? 'login-field';

  return (
    <label className={`${fieldClass} password-field`} htmlFor={id}>
      {label}
      <span className="password-field-control">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          minLength={minLength}
          maxLength={maxLength}
          required={required}
          disabled={disabled}
          aria-describedby={describedBy}
        />
        <button
          type="button"
          className="login-password-toggle password-field-toggle"
          aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          aria-controls={id}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible((current) => !current)}
        >
          <img src={visible ? passwordEye : passwordEyeOff} alt="" aria-hidden="true" />
        </button>
      </span>
    </label>
  );
}
