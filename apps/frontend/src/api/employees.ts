import { changeEmployeeStatusRequestSchema, employeeListResponseSchema, employeeStatusVersionSchema, type ChangeEmployeeStatusRequest, type EmployeeSummary } from '@checador/contracts';
import { apiRequest } from './client';

// The account API has no employee ID; resolve the link across every employee page.
export async function findEmployeeForUser(userId: string): Promise<EmployeeSummary | null> {
  let page = 1;
  for (;;) {
    const result = employeeListResponseSchema.parse(await apiRequest(`/api/employees?page=${page}&pageSize=100`, { notifyAuthFailure: true }));
    const employee = result.items.find((item) => item.userId === userId);
    if (employee) return employee;
    if (page * result.pageSize >= result.total) return null;
    page += 1;
  }
}

export async function changeEmployeeStatus(id: string, input: ChangeEmployeeStatusRequest, csrfToken: string) {
  return employeeStatusVersionSchema.parse(await apiRequest(`/api/employees/${id}/status`, {
    method: 'POST', body: changeEmployeeStatusRequestSchema.parse(input), csrfToken, notifyAuthFailure: true,
  }));
}
