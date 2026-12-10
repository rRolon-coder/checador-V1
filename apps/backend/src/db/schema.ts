import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

export const userRoleEnum = pgEnum('user_role', [
  'ADMIN',
  'AUDITOR',
  'EMPLOYEE',
]);

export const activityActionEnum = pgEnum('activity_action', [
  'BOOTSTRAP_ADMIN_CREATED',
  'LOGIN_SUCCEEDED',
  'LOGIN_FAILED',
  'PASSWORD_CHANGED',
  'PASSWORD_RESET',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_DISABLED',
  'USER_ENABLED',
  'ROLES_CHANGED',
  'SESSIONS_REVOKED',
]);

export const rateLimitScopeEnum = pgEnum('rate_limit_scope', [
  'ACCOUNT',
  'IP',
]);

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    username: varchar('username', { length: 64 }).notNull(),
    displayName: varchar('display_name', { length: 120 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    mustChangePassword: boolean('must_change_password')
      .notNull()
      .default(true),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('users_username_unique').on(table.username),
    check(
      'users_username_normalized',
      sql`${table.username} = lower(trim(${table.username}))`,
    ),
  ],
);

export const userRoles = pgTable(
  'user_roles',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    role: userRoleEnum('role').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    index('user_roles_role_idx').on(table.role, table.userId),
  ],
);

export const sessions = pgTable(
  'sessions',
  {
    sid: varchar('sid').primaryKey(),
    sess: jsonb('sess').$type<Record<string, unknown>>().notNull(),
    expire: timestamp('expire', { withTimezone: true, precision: 6 }).notNull(),
  },
  (table) => [index('sessions_expire_idx').on(table.expire)],
);

export const activityLogs = pgTable(
  'activity_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    action: activityActionEnum('action').notNull(),
    targetRef: varchar('target_ref', { length: 160 }),
    recordedAt: timestamp('recorded_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull(),
  },
  (table) => [
    index('activity_logs_actor_recorded_idx').on(
      table.actorId,
      table.recordedAt,
    ),
    index('activity_logs_target_recorded_idx').on(
      table.targetRef,
      table.recordedAt,
    ),
  ],
);

export const authRateLimits = pgTable(
  'auth_rate_limits',
  {
    scope: rateLimitScopeEnum('scope').notNull(),
    keyHash: varchar('key_hash', { length: 64 }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    windowStartedAt: timestamp('window_started_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    blockedUntil: timestamp('blocked_until', { withTimezone: true }),
  },
  (table) => [
    primaryKey({ columns: [table.scope, table.keyHash] }),
    index('auth_rate_limits_blocked_idx').on(table.blockedUntil),
    check(
      'auth_rate_limits_attempts_nonnegative',
      sql`${table.attempts} >= 0`,
    ),
  ],
);

export type UserRow = typeof users.$inferSelect;
