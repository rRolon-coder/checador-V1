import { overtimeBalanceSchema, overtimePage, periodSchema, estimateSchema, overtimeQuerySchema } from '@checador/contracts';
import { apiRequest } from './client';

const balancePageSchema = overtimePage(overtimeBalanceSchema);
const periodPageSchema = overtimePage(periodSchema);
const estimatePageSchema = overtimePage(estimateSchema);

export type OvertimeAdminQuery = {
  page: number;
  pageSize: number;
  employeeId?: string;
  from?: string;
  to?: string;
  status?: 'ACTIVE' | 'COMPLETED' | 'AUTO_CLOSED' | 'INCOMPLETE';
};

function queryString(input: OvertimeAdminQuery, includeDates: boolean) {
  const parsed = overtimeQuerySchema.parse({
    page: input.page,
    pageSize: input.pageSize,
    ...(input.employeeId ? { employeeId: input.employeeId } : {}),
    ...(includeDates && input.from ? { from: input.from } : {}),
    ...(includeDates && input.to ? { to: input.to } : {}),
    ...(includeDates && input.status ? { status: input.status } : {}),
  });
  return new URLSearchParams(Object.entries(parsed).map(([key, value]) => [key, String(value)])).toString();
}

export async function getOvertimeBalances(input: OvertimeAdminQuery) {
  return balancePageSchema.parse(await apiRequest(`/api/overtime/balances?${queryString(input, false)}`, { notifyAuthFailure: true }));
}

export async function getOvertimePeriods(input: OvertimeAdminQuery) {
  return periodPageSchema.parse(await apiRequest(`/api/overtime/periods?${queryString(input, true)}`, { notifyAuthFailure: true }));
}

export async function getOvertimeEstimates(input: OvertimeAdminQuery) {
  return estimatePageSchema.parse(await apiRequest(`/api/overtime/estimates?${queryString(input, true)}`, { notifyAuthFailure: true }));
}
