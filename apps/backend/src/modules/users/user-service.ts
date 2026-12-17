import {
  rolesSchema,
  type CreateUserRequest,
  type PublicUser,
  type ResetPasswordRequest,
  type Role,
  type UpdateUserRequest,
} from '@checador/contracts';
import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { recordActivity } from '../activity/activity.js';
import { ApiError } from '../../shared/errors.js';
import { hashPassword } from '../../shared/password.js';

const ACCOUNT_ADMIN_LOCK = 4_100_200_300;

interface AccountRow extends QueryResultRow {
  id: string;
  username: string;
  display_name: string;
  password_hash: string;
  enabled: boolean;
  must_change_password: boolean;
  created_at: Date;
  updated_at: Date;
  roles: string[];
}

export interface AccountRecord {
  user: PublicUser;
  passwordHash: string;
}

type DatabaseConnection = Pool | PoolClient;

const accountSelect = `
  select
    u.id,
    u.username,
    u.display_name,
    u.password_hash,
    u.enabled,
    u.must_change_password,
    u.created_at,
    u.updated_at,
    array(
      select ur.role::text
      from user_roles ur
      where ur.user_id = u.id
      order by ur.role::text
    ) as roles
  from users u`;

function mapAccount(row: AccountRow): AccountRecord {
  return {
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      enabled: row.enabled,
      mustChangePassword: row.must_change_password,
      roles: rolesSchema.parse(row.roles),
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    },
    passwordHash: row.password_hash,
  };
}

export async function findAccountById(
  database: DatabaseConnection,
  id: string,
  forUpdate = false,
): Promise<AccountRecord | null> {
  const result = await database.query<AccountRow>(
    `${accountSelect} where u.id = $1 ${forUpdate ? 'for update of u' : ''}`,
    [id],
  );
  const row = result.rows[0];
  return row === undefined ? null : mapAccount(row);
}

export async function findAccountByUsername(
  database: DatabaseConnection,
  username: string,
): Promise<AccountRecord | null> {
  const result = await database.query<AccountRow>(
    `${accountSelect} where u.username = $1`,
    [username],
  );
  const row = result.rows[0];
  return row === undefined ? null : mapAccount(row);
}

async function insertRoles(
  client: PoolClient,
  userId: string,
  roles: Role[],
): Promise<void> {
  await client.query(
    `insert into user_roles (user_id, role)
     select $1, role
     from unnest($2::user_role[]) as role`,
    [userId, roles],
  );
}

async function revokeSessions(
  database: DatabaseConnection,
  userId: string,
): Promise<number> {
  const result = await database.query(
    `delete from sessions where sess->>'userId' = $1`,
    [userId],
  );
  return result.rowCount ?? 0;
}

async function assertEnabledAdministratorExists(
  client: PoolClient,
): Promise<void> {
  const result = await client.query<{ count: string }>(
    `select count(distinct u.id)::text as count
     from users u
     join user_roles ur on ur.user_id = u.id and ur.role = 'ADMIN'
     where u.enabled`,
  );

  if (Number(result.rows[0]?.count ?? 0) < 1) {
    throw new ApiError(
      409,
      'LAST_ADMIN_REQUIRED',
      'Debe permanecer al menos una cuenta administradora habilitada.',
    );
  }
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === '23505'
  );
}

export class UserService {
  constructor(private readonly pool: Pool) {}

  async getById(id: string): Promise<PublicUser> {
    const account = await findAccountById(this.pool, id);
    if (account === null) {
      throw new ApiError(404, 'USER_NOT_FOUND', 'La cuenta no existe.');
    }
    return account.user;
  }

  async list(search?: string): Promise<PublicUser[]> {
    const filter = search?.trim();
    const result = await this.pool.query<AccountRow>(
      `${accountSelect}
       ${filter === undefined || filter === '' ? '' : 'where u.username ilike $1 or u.display_name ilike $1'}
       order by u.username`,
      filter === undefined || filter === '' ? [] : [`%${filter}%`],
    );
    return result.rows.map((row) => mapAccount(row).user);
  }

  async create(
    actorId: string,
    input: CreateUserRequest,
  ): Promise<PublicUser> {
    const passwordHash = await hashPassword(input.temporaryPassword);
    const client = await this.pool.connect();

    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock($1)', [ACCOUNT_ADMIN_LOCK]);
      const inserted = await client.query<{ id: string }>(
        `insert into users
          (username, display_name, password_hash, enabled, must_change_password)
         values ($1, $2, $3, true, true)
         returning id`,
        [input.username, input.displayName, passwordHash],
      );
      const userId = inserted.rows[0]?.id;
      if (userId === undefined) throw new Error('User insert returned no id');

      await insertRoles(client, userId, input.roles);
      await recordActivity(client, {
        actorId,
        action: 'USER_CREATED',
        targetRef: userId,
        metadata: { roles: input.roles },
      });

      const account = await findAccountById(client, userId);
      if (account === null) throw new Error('Created user not found');
      await client.query('commit');
      return account.user;
    } catch (error: unknown) {
      await client.query('rollback');
      if (isUniqueViolation(error)) {
        throw new ApiError(
          409,
          'USERNAME_ALREADY_EXISTS',
          'El nombre de usuario ya está registrado.',
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async update(
    actorId: string,
    userId: string,
    input: UpdateUserRequest,
  ): Promise<PublicUser> {
    const client = await this.pool.connect();

    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock($1)', [ACCOUNT_ADMIN_LOCK]);
      const previous = await findAccountById(client, userId, true);
      if (previous === null) {
        throw new ApiError(404, 'USER_NOT_FOUND', 'La cuenta no existe.');
      }

      await client.query(
        `update users
         set display_name = coalesce($2, display_name),
             enabled = coalesce($3, enabled),
             updated_at = now()
         where id = $1`,
        [userId, input.displayName ?? null, input.enabled ?? null],
      );

      if (input.roles !== undefined) {
        const linkedEmployee = await client.query<{ id: string }>(
          'select id from employees where user_id = $1',
          [userId],
        );
        if (
          linkedEmployee.rows[0] !== undefined &&
          (!input.roles.includes('EMPLOYEE') || input.roles.includes('AUDITOR'))
        ) {
          throw new ApiError(
            409,
            'ACCOUNT_LINKED_TO_EMPLOYEE',
            'Desvincula primero la cuenta del trabajador para retirar el rol EMPLOYEE.',
          );
        }
        await client.query('delete from user_roles where user_id = $1', [userId]);
        await insertRoles(client, userId, input.roles);
      }

      await assertEnabledAdministratorExists(client);
      const updated = await findAccountById(client, userId);
      if (updated === null) throw new Error('Updated user not found');

      const rolesChanged =
        input.roles !== undefined &&
        previous.user.roles.join(',') !== updated.user.roles.join(',');
      const enabledChanged = previous.user.enabled !== updated.user.enabled;

      if(rolesChanged&&!updated.user.roles.includes('EMPLOYEE'))await client.query("update push_subscriptions set enabled=false,revoked_at=now(),updated_at=now(),revocation_reason='ROLE_REMOVED',endpoint=null,p256dh=null,auth=null where user_id=$1 and enabled",[userId]);
      if (rolesChanged || (enabledChanged && !updated.user.enabled)) {
        const revokedCount = await revokeSessions(client, userId);
        await recordActivity(client, {
          actorId,
          action: 'SESSIONS_REVOKED',
          targetRef: userId,
          metadata: { reason: rolesChanged ? 'ROLES_CHANGED' : 'USER_DISABLED', revokedCount },
        });
      }

      if (rolesChanged) {
        await recordActivity(client, {
          actorId,
          action: 'ROLES_CHANGED',
          targetRef: userId,
          metadata: { before: previous.user.roles, after: updated.user.roles },
        });
      }

      if (enabledChanged) {
        await recordActivity(client, {
          actorId,
          action: updated.user.enabled ? 'USER_ENABLED' : 'USER_DISABLED',
          targetRef: userId,
        });
      }

      if (input.displayName !== undefined) {
        await recordActivity(client, {
          actorId,
          action: 'USER_UPDATED',
          targetRef: userId,
          metadata: { fields: ['displayName'] },
        });
      }

      await client.query('commit');
      return updated.user;
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async resetPassword(
    actorId: string,
    userId: string,
    input: ResetPasswordRequest,
  ): Promise<void> {
    const passwordHash = await hashPassword(input.temporaryPassword);
    const client = await this.pool.connect();

    try {
      await client.query('begin');
      const account = await findAccountById(client, userId, true);
      if (account === null) {
        throw new ApiError(404, 'USER_NOT_FOUND', 'La cuenta no existe.');
      }
      await client.query(
        `update users
         set password_hash = $2,
             must_change_password = true,
             updated_at = now()
         where id = $1`,
        [userId, passwordHash],
      );
      const revokedCount = await revokeSessions(client, userId);
      await recordActivity(client, {
        actorId,
        action: 'PASSWORD_RESET',
        targetRef: userId,
      });
      await recordActivity(client, {
        actorId,
        action: 'SESSIONS_REVOKED',
        targetRef: userId,
        metadata: { reason: 'PASSWORD_RESET', revokedCount },
      });
      await client.query('commit');
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async revokeSessions(actorId: string, userId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      if ((await findAccountById(client, userId)) === null) {
        throw new ApiError(404, 'USER_NOT_FOUND', 'La cuenta no existe.');
      }
      const revokedCount = await revokeSessions(client, userId);
      await recordActivity(client, {
        actorId,
        action: 'SESSIONS_REVOKED',
        targetRef: userId,
        metadata: { reason: 'ADMIN_REQUEST', revokedCount },
      });
      await client.query('commit');
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async bootstrapAdmin(
    username: string,
    displayName: string,
    password: string,
  ): Promise<PublicUser> {
    const passwordHash = await hashPassword(password);
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock($1)', [ACCOUNT_ADMIN_LOCK]);
      const adminCount = await client.query<{ count: string }>(
        `select count(distinct u.id)::text as count
         from users u
         join user_roles ur on ur.user_id = u.id and ur.role = 'ADMIN'
         where u.enabled`,
      );
      if (Number(adminCount.rows[0]?.count ?? 0) > 0) {
        throw new ApiError(
          409,
          'BOOTSTRAP_ALREADY_COMPLETED',
          'Ya existe una cuenta administradora habilitada.',
        );
      }

      const inserted = await client.query<{ id: string }>(
        `insert into users
          (username, display_name, password_hash, enabled, must_change_password)
         values ($1, $2, $3, true, true)
         returning id`,
        [username, displayName, passwordHash],
      );
      const userId = inserted.rows[0]?.id;
      if (userId === undefined) throw new Error('Admin insert returned no id');
      await insertRoles(client, userId, ['ADMIN']);
      await recordActivity(client, {
        actorId: null,
        action: 'BOOTSTRAP_ADMIN_CREATED',
        targetRef: userId,
      });
      const account = await findAccountById(client, userId);
      if (account === null) throw new Error('Created admin not found');
      await client.query('commit');
      return account.user;
    } catch (error: unknown) {
      await client.query('rollback');
      if (isUniqueViolation(error)) {
        throw new ApiError(
          409,
          'USERNAME_ALREADY_EXISTS',
          'El nombre de usuario ya está registrado.',
        );
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
