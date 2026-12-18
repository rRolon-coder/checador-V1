import { z } from 'zod';
import { authorizationInputSchema, authorizationSchema, overtimeBalanceSchema } from '@checador/contracts';
import { apiRequest } from './client';

const authorizationHistoryResponseSchema = z.object({ items: z.array(authorizationSchema) });

export async function getEmployeeOvertime(employeeId: string) {
  return overtimeBalanceSchema.parse(await apiRequest(`/api/employees/${employeeId}/overtime`, { notifyAuthFailure: true }));
}

export async function getEmployeeOvertimeAuthorizationHistory(employeeId: string) {
  return authorizationHistoryResponseSchema.parse(await apiRequest(`/api/employees/${employeeId}/overtime/authorization/history`, { notifyAuthFailure: true }));
}

export async function setEmployeeOvertimeAuthorization(employeeId: string, overtimeEnabled: boolean, csrfToken: string) {
  return authorizationSchema.parse(await apiRequest(`/api/employees/${employeeId}/overtime/authorization`, {
    method: 'PUT',
    body: authorizationInputSchema.parse({ overtimeEnabled }),
    csrfToken,
    notifyAuthFailure: true,
  }));
}
