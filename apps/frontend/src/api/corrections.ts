import {
  attendanceHistoryDetailSchema, justifyAttendanceRequestSchema,
  completeAttendanceRequestSchema, correctAttendanceRequestSchema,
  invalidateAttendanceRequestSchema, revokeJustificationRequestSchema, type JustifyAttendanceRequest,
  type CompleteAttendanceRequest, type CorrectAttendanceRequest,
  type InvalidateAttendanceRequest, type RevokeJustificationRequest,
} from '@checador/contracts';
import { apiRequest } from './client';

const endpoint: Record<'JUSTIFY' | 'COMPLETE' | 'CORRECT' | 'INVALIDATE', string> = {
  JUSTIFY: '/api/attendance/interventions/justify',
  COMPLETE: '/api/attendance/interventions/complete',
  CORRECT: '/api/attendance/interventions/correct',
  INVALIDATE: '/api/attendance/interventions/invalidate',
};

export async function getAttendanceDetail(employeeId: string, workDate: string) {
  return attendanceHistoryDetailSchema.parse(await apiRequest(`/api/attendance/history/${employeeId}/${workDate}`, { notifyAuthFailure: true }));
}
export async function justifyAttendance(input: JustifyAttendanceRequest, csrfToken: string) {
  return attendanceHistoryDetailSchema.parse(await apiRequest(endpoint.JUSTIFY, { method: 'POST', body: justifyAttendanceRequestSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
export async function completeAttendance(input: CompleteAttendanceRequest, csrfToken: string) {
  return attendanceHistoryDetailSchema.parse(await apiRequest(endpoint.COMPLETE, { method: 'POST', body: completeAttendanceRequestSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
export async function correctAttendance(input: CorrectAttendanceRequest, csrfToken: string) {
  return attendanceHistoryDetailSchema.parse(await apiRequest(endpoint.CORRECT, { method: 'POST', body: correctAttendanceRequestSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
export async function invalidateAttendance(input: InvalidateAttendanceRequest, csrfToken: string) {
  return attendanceHistoryDetailSchema.parse(await apiRequest(endpoint.INVALIDATE, { method: 'POST', body: invalidateAttendanceRequestSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
export async function revokeJustification(input: RevokeJustificationRequest, csrfToken: string) {
  return attendanceHistoryDetailSchema.parse(await apiRequest('/api/attendance/interventions/revoke-justification', { method: 'POST', body: revokeJustificationRequestSchema.parse(input), csrfToken, notifyAuthFailure: true }));
}
