import type { Pool, PoolClient } from 'pg';

export type ActivityAction =
  | 'BOOTSTRAP_ADMIN_CREATED'
  | 'LOGIN_SUCCEEDED'
  | 'LOGIN_FAILED'
  | 'PASSWORD_CHANGED'
  | 'PASSWORD_RESET'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'USER_DISABLED'
  | 'USER_ENABLED'
  | 'ROLES_CHANGED'
  | 'SESSIONS_REVOKED'
  | 'EMPLOYEE_CREATED'
  | 'EMPLOYEE_UPDATED'
  | 'EMPLOYEE_ACCOUNT_LINKED'
  | 'EMPLOYEE_STATUS_CHANGED'
  | 'EMPLOYEE_PHONE_CHANGED'
  | 'SCHEDULE_CHANGED'
  | 'SCHEDULE_ASSIGNED'
  | 'ZONE_CHANGED'
  | 'ZONE_ASSIGNED'
  | 'SETTINGS_CHANGED'
  | 'ATTENDANCE_INTERVENED';

interface ActivityInput {
  actorId: string | null;
  action: ActivityAction;
  targetRef: string | null;
  metadata?: Record<string, unknown>;
}

export async function recordActivity(
  database: Pool | PoolClient,
  input: ActivityInput,
): Promise<void> {
  await database.query(
    `insert into activity_logs (actor_id, action, target_ref, metadata)
     values ($1, $2, $3, $4::jsonb)`,
    [
      input.actorId,
      input.action,
      input.targetRef,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}
