import { createHash, randomBytes } from 'node:crypto';

import type { PublicUser } from '@checador/contracts';
import type { Pool } from 'pg';

import type { Environment } from '../../config/env.js';
import { ApiError } from '../../shared/errors.js';
import { hashPassword, verifyPassword } from '../../shared/password.js';
import { recordActivity } from '../activity/activity.js';
import {
  findAccountById,
  findAccountByUsername,
} from '../users/user-service.js';

interface RateKey {
  scope: 'ACCOUNT' | 'IP';
  hash: string;
}

function hashRateKey(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export class AuthService {
  private readonly dummyHash: Promise<string>;

  constructor(
    private readonly pool: Pool,
    private readonly environment: Environment,
  ) {
    this.dummyHash = hashPassword(randomBytes(32).toString('hex'));
  }

  private getRateKeys(username: string, ip: string): RateKey[] {
    return [
      { scope: 'ACCOUNT', hash: hashRateKey(username) },
      { scope: 'IP', hash: hashRateKey(ip) },
    ];
  }

  private async isBlocked(keys: RateKey[]): Promise<boolean> {
    const result = await this.pool.query<{ blocked: boolean }>(
      `select exists (
         select 1
         from auth_rate_limits
         where (scope, key_hash) in (('ACCOUNT', $1), ('IP', $2))
           and blocked_until > now()
       ) as blocked`,
      [keys[0]?.hash, keys[1]?.hash],
    );
    return result.rows[0]?.blocked ?? false;
  }

  private async registerFailure(keys: RateKey[]): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      for (const key of keys) {
        await client.query(
          `insert into auth_rate_limits
            (scope, key_hash, attempts, window_started_at, blocked_until)
           values ($1, $2, 1, now(), null)
           on conflict (scope, key_hash) do update
           set attempts = case
                 when auth_rate_limits.window_started_at <=
                      now() - make_interval(mins => $3::int)
                   then 1
                 else auth_rate_limits.attempts + 1
               end,
               window_started_at = case
                 when auth_rate_limits.window_started_at <=
                      now() - make_interval(mins => $3::int)
                   then now()
                 else auth_rate_limits.window_started_at
               end,
               blocked_until = case
                 when auth_rate_limits.window_started_at <=
                      now() - make_interval(mins => $3::int)
                   then null
                 when auth_rate_limits.attempts + 1 >= $4::int
                   then now() + make_interval(mins => $5::int)
                 else auth_rate_limits.blocked_until
               end`,
          [
            key.scope,
            key.hash,
            this.environment.LOGIN_WINDOW_MINUTES,
            this.environment.LOGIN_MAX_ATTEMPTS,
            this.environment.LOGIN_BLOCK_MINUTES,
          ],
        );
      }
      await client.query('commit');
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async login(username: string, password: string, ip: string): Promise<PublicUser> {
    const keys = this.getRateKeys(username, ip);
    if (await this.isBlocked(keys)) {
      await recordActivity(this.pool, {
        actorId: null,
        action: 'LOGIN_FAILED',
        targetRef: null,
        metadata: { reason: 'RATE_LIMITED' },
      });
      throw new ApiError(
        429,
        'LOGIN_RATE_LIMITED',
        'Demasiados intentos. Inténtalo nuevamente más tarde.',
      );
    }

    const account = await findAccountByUsername(this.pool, username);
    const passwordHash = account?.passwordHash ?? (await this.dummyHash);
    const passwordMatches = await verifyPassword(passwordHash, password);

    if (account === null || !passwordMatches || !account.user.enabled) {
      await this.registerFailure(keys);
      await recordActivity(this.pool, {
        actorId: account?.user.id ?? null,
        action: 'LOGIN_FAILED',
        targetRef: account?.user.id ?? null,
        metadata: {
          reason: account !== null && !account.user.enabled ? 'DISABLED' : 'INVALID_CREDENTIALS',
        },
      });
      throw new ApiError(
        401,
        'INVALID_CREDENTIALS',
        'El usuario o la contraseña no son válidos.',
      );
    }

    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `delete from auth_rate_limits
         where (scope, key_hash) in (('ACCOUNT', $1), ('IP', $2))`,
        [keys[0]?.hash, keys[1]?.hash],
      );
      await recordActivity(client, {
        actorId: account.user.id,
        action: 'LOGIN_SUCCEEDED',
        targetRef: account.user.id,
      });
      await client.query('commit');
      return account.user;
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<PublicUser> {
    const account = await findAccountById(this.pool, userId);
    if (
      account === null ||
      !account.user.enabled ||
      !(await verifyPassword(account.passwordHash, currentPassword))
    ) {
      throw new ApiError(
        400,
        'CURRENT_PASSWORD_INVALID',
        'La contraseña actual no es válida.',
      );
    }

    const passwordHash = await hashPassword(newPassword);
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query(
        `update users
         set password_hash = $2,
             must_change_password = false,
             updated_at = now()
         where id = $1`,
        [userId, passwordHash],
      );
      await client.query(`delete from sessions where sess->>'userId' = $1`, [
        userId,
      ]);
      await recordActivity(client, {
        actorId: userId,
        action: 'PASSWORD_CHANGED',
        targetRef: userId,
      });
      const updated = await findAccountById(client, userId);
      if (updated === null) throw new Error('Updated user not found');
      await client.query('commit');
      return updated.user;
    } catch (error: unknown) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }
}
