import type { Role } from '@checador/contracts';

const roleLabels: Record<Role, string> = {
  ADMIN: 'Administrador',
  AUDITOR: 'Auditor',
  EMPLOYEE: 'Trabajador',
};

interface RolePickerProps {
  roles: Role[];
  onChange: (roles: Role[]) => void;
}

export function RolePicker({ roles, onChange }: RolePickerProps) {
  const toggle = (role: Role, checked: boolean) => {
    if (!checked) {
      onChange(roles.filter((current) => current !== role));
      return;
    }
    if (role === 'AUDITOR') {
      onChange(['AUDITOR']);
      return;
    }
    onChange([...roles.filter((current) => current !== 'AUDITOR'), role]);
  };

  return (
    <fieldset className="role-picker">
      <legend>Roles</legend>
      {(Object.keys(roleLabels) as Role[]).map((role) => (
        <label key={role}>
          <input
            type="checkbox"
            checked={roles.includes(role)}
            onChange={(event) => toggle(role, event.target.checked)}
          />
          {roleLabels[role]}
        </label>
      ))}
    </fieldset>
  );
}
