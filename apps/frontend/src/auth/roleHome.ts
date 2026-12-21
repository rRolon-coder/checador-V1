import type { Role } from '@checador/contracts';

/** Keeps the role precedence consistent for combined-role accounts. */
export function getRoleHomePath(roles: Role[]): string {
  if (roles.includes('ADMIN')) return '/';
  if (roles.includes('AUDITOR')) return '/auditor';
  if (roles.includes('EMPLOYEE')) return '/employee';
  return '/';
}
