import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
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

export const signingKeyLifecycleActionEnum = pgEnum(
  'signing_key_lifecycle_action',
  ['ACTIVATE', 'RETIRE', 'REVOKE'],
);

export const integrityActorTypeEnum = pgEnum('integrity_actor_type', [
  'SYSTEM',
  'USER',
]);

export const integritySourceEnum = pgEnum('integrity_source', [
  'SYSTEM',
  'ADMIN',
  'EMPLOYEE',
  'WHATSAPP',
  'JOB',
]);

export const jobStateEnum = pgEnum('job_state', [
  'PENDING',
  'RUNNING',
  'COMPLETED',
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

export const installation = pgTable(
  'installation',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    singleton: boolean('singleton').notNull().default(true),
    timezone: varchar('timezone', { length: 100 }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('installation_singleton_unique').on(table.singleton),
    check('installation_singleton_true', sql`${table.singleton}`),
  ],
);

export const signingKeys = pgTable(
  'signing_keys',
  {
    keyId: varchar('key_id', { length: 80 }).primaryKey(),
    publicKey: text('public_key').notNull(),
    fingerprint: varchar('fingerprint', { length: 64 }).notNull(),
    validFrom: timestamp('valid_from', { withTimezone: true, precision: 3 })
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('signing_keys_fingerprint_unique').on(table.fingerprint),
    check(
      'signing_keys_key_id_format',
      sql`${table.keyId} ~ '^ed25519:[0-9a-f]{64}$'`,
    ),
    check(
      'signing_keys_fingerprint_format',
      sql`${table.fingerprint} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

export const signingKeyLifecycleEvents = pgTable(
  'signing_key_lifecycle_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    sequence: bigserial('sequence', { mode: 'bigint' }).notNull(),
    keyId: varchar('key_id', { length: 80 })
      .notNull()
      .references(() => signingKeys.keyId, { onDelete: 'restrict' }),
    action: signingKeyLifecycleActionEnum('action').notNull(),
    recordedAt: timestamp('recorded_at', {
      withTimezone: true,
      precision: 3,
    })
      .notNull()
      .defaultNow(),
    reason: text('reason'),
    actorRef: varchar('actor_ref', { length: 160 }),
  },
  (table) => [
    index('signing_key_lifecycle_key_recorded_idx').on(
      table.keyId,
      table.sequence,
    ),
    uniqueIndex('signing_key_lifecycle_sequence_unique').on(table.sequence),
    check(
      'signing_key_lifecycle_revocation_reason',
      sql`${table.action} <> 'REVOKE' OR nullif(trim(${table.reason}), '') IS NOT NULL`,
    ),
  ],
);

export const chainHead = pgTable(
  'chain_head',
  {
    installationId: uuid('installation_id')
      .primaryKey()
      .references(() => installation.id, { onDelete: 'restrict' }),
    lastSequence: bigint('last_sequence', { mode: 'bigint' })
      .notNull()
      .default(sql`0`),
    lastHash: varchar('last_hash', { length: 64 }).notNull(),
  },
  (table) => [
    check('chain_head_sequence_nonnegative', sql`${table.lastSequence} >= 0`),
    check(
      'chain_head_hash_format',
      sql`${table.lastHash} ~ '^[0-9a-f]{64}$'`,
    ),
  ],
);

export const integrityEvents = pgTable(
  'integrity_events',
  {
    sequence: bigint('sequence', { mode: 'bigint' }).primaryKey(),
    eventId: uuid('event_id').notNull(),
    installationId: uuid('installation_id')
      .notNull()
      .references(() => installation.id, { onDelete: 'restrict' }),
    eventType: varchar('event_type', { length: 80 }).notNull(),
    employeeId: uuid('employee_id'),
    recordedAt: timestamp('recorded_at', { withTimezone: true, precision: 3 })
      .notNull(),
    effectiveAt: timestamp('effective_at', {
      withTimezone: true,
      precision: 3,
    }),
    actorType: integrityActorTypeEnum('actor_type').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, {
      onDelete: 'restrict',
    }),
    source: integritySourceEnum('source').notNull(),
    keyId: varchar('key_id', { length: 80 })
      .notNull()
      .references(() => signingKeys.keyId, { onDelete: 'restrict' }),
    previousHash: varchar('previous_hash', { length: 64 }).notNull(),
    eventHash: varchar('event_hash', { length: 64 }).notNull(),
    signature: text('signature').notNull(),
    canonicalPayload: text('canonical_payload').notNull(),
  },
  (table) => [
    uniqueIndex('integrity_events_event_id_unique').on(table.eventId),
    uniqueIndex('integrity_events_hash_unique').on(table.eventHash),
    index('integrity_events_employee_effective_idx').on(
      table.employeeId,
      table.effectiveAt,
    ),
    index('integrity_events_recorded_idx').on(table.recordedAt),
    index('integrity_events_type_idx').on(table.eventType),
    check('integrity_events_sequence_positive', sql`${table.sequence} > 0`),
    check(
      'integrity_events_event_type_format',
      sql`${table.eventType} ~ '^[A-Z][A-Z0-9_]{0,79}$'`,
    ),
    check(
      'integrity_events_actor_consistency',
      sql`(${table.actorType} = 'SYSTEM' AND ${table.actorUserId} IS NULL) OR (${table.actorType} = 'USER' AND ${table.actorUserId} IS NOT NULL)`,
    ),
    check(
      'integrity_events_previous_hash_format',
      sql`${table.previousHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'integrity_events_event_hash_format',
      sql`${table.eventHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'integrity_events_signature_format',
      sql`${table.signature} ~ '^[A-Za-z0-9+/]{86}==$'`,
    ),
  ],
);

export const checkpoints = pgTable(
  'checkpoints',
  {
    sequence: bigint('sequence', { mode: 'bigint' }).primaryKey(),
    installationId: uuid('installation_id')
      .notNull()
      .references(() => installation.id, { onDelete: 'restrict' }),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    generatedAt: timestamp('generated_at', {
      withTimezone: true,
      precision: 3,
    }).notNull(),
    lastEventSequence: bigint('last_event_sequence', { mode: 'bigint' })
      .notNull(),
    lastEventHash: varchar('last_event_hash', { length: 64 }).notNull(),
    previousCheckpointHash: varchar('previous_checkpoint_hash', {
      length: 64,
    }).notNull(),
    checkpointHash: varchar('checkpoint_hash', { length: 64 }).notNull(),
    keyId: varchar('key_id', { length: 80 })
      .notNull()
      .references(() => signingKeys.keyId, { onDelete: 'restrict' }),
    signature: text('signature').notNull(),
    canonicalPayload: text('canonical_payload').notNull(),
  },
  (table) => [
    uniqueIndex('checkpoints_installation_date_unique').on(
      table.installationId,
      table.localDate,
    ),
    uniqueIndex('checkpoints_hash_unique').on(table.checkpointHash),
    check('checkpoints_sequence_positive', sql`${table.sequence} > 0`),
    check(
      'checkpoints_event_sequence_nonnegative',
      sql`${table.lastEventSequence} >= 0`,
    ),
    check(
      'checkpoints_last_event_hash_format',
      sql`${table.lastEventHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'checkpoints_previous_hash_format',
      sql`${table.previousCheckpointHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'checkpoints_hash_format',
      sql`${table.checkpointHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      'checkpoints_signature_format',
      sql`${table.signature} ~ '^[A-Za-z0-9+/]{86}==$'`,
    ),
  ],
);

export const jobs = pgTable(
  'jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    kind: varchar('kind', { length: 80 }).notNull(),
    logicalKey: varchar('logical_key', { length: 180 }).notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    runAt: timestamp('run_at', { withTimezone: true, precision: 3 }).notNull(),
    state: jobStateEnum('state').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    leaseUntil: timestamp('lease_until', { withTimezone: true, precision: 3 }),
    completedAt: timestamp('completed_at', {
      withTimezone: true,
      precision: 3,
    }),
    lastError: varchar('last_error', { length: 160 }),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('jobs_logical_key_unique').on(table.logicalKey),
    index('jobs_due_idx').on(table.state, table.runAt),
    check('jobs_kind_supported', sql`${table.kind} = 'DAILY_CHECKPOINT'`),
    check('jobs_attempts_nonnegative', sql`${table.attempts} >= 0`),
  ],
);

export type UserRow = typeof users.$inferSelect;
