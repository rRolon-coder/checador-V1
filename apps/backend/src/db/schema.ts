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
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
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
  'EMPLOYEE_CREATED',
  'EMPLOYEE_UPDATED',
  'EMPLOYEE_ACCOUNT_LINKED',
  'EMPLOYEE_STATUS_CHANGED',
  'EMPLOYEE_PHONE_CHANGED',
  'SCHEDULE_CHANGED',
  'SCHEDULE_ASSIGNED',
  'ZONE_CHANGED',
  'ZONE_ASSIGNED',
  'SETTINGS_CHANGED',
  'ATTENDANCE_INTERVENED',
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

export const employeeStatusEnum = pgEnum('employee_status', ['ACTIVE', 'SUSPENDED', 'INACTIVE']);
export const phoneBindingActionEnum = pgEnum('phone_binding_action', ['BIND', 'UNBIND']);
export const scheduleAssignmentActionEnum = pgEnum('schedule_assignment_action', ['ASSIGN', 'UNASSIGN']);
export const zoneAssignmentActionEnum = pgEnum('zone_assignment_action', ['GRANT', 'REVOKE']);
export const attendanceMovementTypeEnum = pgEnum('attendance_movement_type', ['CHECK_IN', 'TEMPORARY_EXIT', 'TEMPORARY_RETURN', 'CHECK_OUT']);
export const attendanceOperationalStateEnum = pgEnum('attendance_operational_state', ['OUTSIDE', 'WORKING', 'ON_PERMISSION']);
export const attendanceDayStatusEnum = pgEnum('attendance_day_status', ['OPEN', 'COMPLETED', 'INCOMPLETE']);
export const attendanceClassificationEnum = pgEnum('attendance_classification', ['ON_TIME', 'LATE', 'EARLY', 'AFTER_SCHEDULE']);
export const attendanceInterventionActionEnum = pgEnum('attendance_intervention_action', ['JUSTIFY', 'COMPLETE', 'CORRECT', 'INVALIDATE']);
export const attendanceInterventionScopeEnum = pgEnum('attendance_intervention_scope', ['DAY', 'MOVEMENT']);
export const whatsappTaskStateEnum = pgEnum('whatsapp_task_state', ['PENDING', 'RUNNING', 'COMPLETED', 'DEAD']);
export const whatsappConversationStateEnum = pgEnum('whatsapp_conversation_state', ['IDLE', 'AWAITING_ACTION', 'AWAITING_REASON', 'AWAITING_LOCATION']);
export const whatsappOutboxTypeEnum = pgEnum('whatsapp_outbox_type', ['TEXT', 'BUTTONS', 'LOCATION_REQUEST']);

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

export const employees = pgTable(
  'employees',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'restrict' }),
    employeeNumber: varchar('employee_number', { length: 40 }).notNull(),
    fullName: varchar('full_name', { length: 160 }).notNull(),
    hireDate: date('hire_date', { mode: 'string' }),
    socialSecurityNumber: varchar('social_security_number', { length: 11 }),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('employees_user_unique').on(table.userId),
    uniqueIndex('employees_nss_unique').on(table.socialSecurityNumber),
    check('employees_nss_format', sql`${table.socialSecurityNumber} ~ '^[0-9]{11}$'`),
    uniqueIndex('employees_number_unique').on(table.employeeNumber),
    check('employees_number_not_blank', sql`nullif(trim(${table.employeeNumber}), '') is not null`),
    check('employees_name_not_blank', sql`nullif(trim(${table.fullName}), '') is not null`),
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
    employeeId: uuid('employee_id').references(() => employees.id, { onDelete: 'restrict' }),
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
    check('jobs_kind_supported', sql`${table.kind} in ('DAILY_CHECKPOINT', 'EMPLOYEE_REACTIVATION', 'ATTENDANCE_AUTO_CLOSE', 'WHATSAPP_INBOX', 'WHATSAPP_OUTBOX')`),
    check('jobs_attempts_nonnegative', sql`${table.attempts} >= 0`),
  ],
);

const historicalColumns = () => ({
  recordedAt: timestamp('recorded_at', { withTimezone: true, precision: 3 }).notNull(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'restrict' }),
  content: jsonb('content').$type<Record<string, unknown>>().notNull(),
  canonicalContent: text('canonical_content').notNull(),
  contentHash: varchar('content_hash', { length: 64 }).notNull(),
  eventId: uuid('event_id').notNull().references(() => integrityEvents.eventId, { onDelete: 'restrict' }),
});

export const employeeStatusVersions = pgTable(
  'employee_status_versions',
  {
    id: uuid('id').primaryKey(),
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    previousStatus: employeeStatusEnum('previous_status'),
    status: employeeStatusEnum('status').notNull(),
    reason: text('reason'),
    effectiveFrom: timestamp('effective_from', { withTimezone: true, precision: 3 }).notNull(),
    suspensionEndDate: date('suspension_end_date', { mode: 'string' }),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('employee_status_event_unique').on(table.eventId),
    uniqueIndex('employee_status_effective_unique').on(table.employeeId, table.effectiveFrom),
    index('employee_status_effective_idx').on(table.employeeId, table.effectiveFrom, table.recordedAt),
    check('employee_status_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
    check('employee_status_reason_required', sql`${table.status} <> 'SUSPENDED' OR nullif(trim(${table.reason}), '') is not null`),
    check('employee_status_end_only_suspended', sql`${table.status} = 'SUSPENDED' OR ${table.suspensionEndDate} is null`),
  ],
);

export const employeePhoneVersions = pgTable(
  'employee_phone_versions',
  {
    id: uuid('id').primaryKey(),
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    phoneE164: varchar('phone_e164', { length: 16 }).notNull(),
    action: phoneBindingActionEnum('action').notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true, precision: 3 }).notNull(),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('employee_phone_event_unique').on(table.eventId),
    index('employee_phone_history_idx').on(table.employeeId, table.effectiveFrom, table.recordedAt),
    check('employee_phone_e164_format', sql`${table.phoneE164} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('employee_phone_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const activePhoneBindings = pgTable(
  'active_phone_bindings',
  {
    employeeId: uuid('employee_id').primaryKey().references(() => employees.id, { onDelete: 'restrict' }),
    phoneE164: varchar('phone_e164', { length: 16 }).notNull(),
    versionId: uuid('version_id').notNull().references(() => employeePhoneVersions.id, { onDelete: 'restrict' }),
  },
  (table) => [uniqueIndex('active_phone_number_unique').on(table.phoneE164)],
);

export const schedules = pgTable('schedules', {
  id: uuid('id').defaultRandom().primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
});

export const scheduleVersions = pgTable(
  'schedule_versions',
  {
    id: uuid('id').primaryKey(),
    scheduleId: uuid('schedule_id').notNull().references(() => schedules.id, { onDelete: 'restrict' }),
    version: integer('version').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    enabled: boolean('enabled').notNull(),
    effectiveFromDate: date('effective_from_date', { mode: 'string' }).notNull(),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('schedule_version_number_unique').on(table.scheduleId, table.version),
    uniqueIndex('schedule_version_effective_unique').on(table.scheduleId, table.effectiveFromDate),
    uniqueIndex('schedule_version_event_unique').on(table.eventId),
    index('schedule_version_effective_idx').on(table.scheduleId, table.effectiveFromDate, table.version),
    check('schedule_version_positive', sql`${table.version} > 0`),
    check('schedule_version_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const scheduleVersionDays = pgTable(
  'schedule_version_days',
  {
    versionId: uuid('version_id').notNull().references(() => scheduleVersions.id, { onDelete: 'restrict' }),
    weekday: integer('weekday').notNull(),
    isWorkday: boolean('is_workday').notNull(),
    startTime: time('start_time', { precision: 0 }),
    endTime: time('end_time', { precision: 0 }),
  },
  (table) => [
    primaryKey({ columns: [table.versionId, table.weekday] }),
    check('schedule_day_weekday_range', sql`${table.weekday} between 1 and 7`),
    check('schedule_day_times', sql`(${table.isWorkday} and ${table.startTime} is not null and ${table.endTime} is not null and ${table.endTime} > ${table.startTime}) or (not ${table.isWorkday} and ${table.startTime} is null and ${table.endTime} is null)`),
  ],
);

export const employeeScheduleAssignments = pgTable(
  'employee_schedule_assignments',
  {
    id: uuid('id').primaryKey(),
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    scheduleId: uuid('schedule_id').references(() => schedules.id, { onDelete: 'restrict' }),
    action: scheduleAssignmentActionEnum('action').notNull(),
    effectiveFromDate: date('effective_from_date', { mode: 'string' }).notNull(),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('employee_schedule_event_unique').on(table.eventId),
    uniqueIndex('employee_schedule_effective_unique').on(table.employeeId, table.effectiveFromDate),
    index('employee_schedule_effective_idx').on(table.employeeId, table.effectiveFromDate, table.recordedAt),
    check('employee_schedule_action_target', sql`(${table.action} = 'ASSIGN' and ${table.scheduleId} is not null) or (${table.action} = 'UNASSIGN' and ${table.scheduleId} is null)`),
    check('employee_schedule_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const zones = pgTable('zones', {
  id: uuid('id').defaultRandom().primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
});

export const zoneVersions = pgTable(
  'zone_versions',
  {
    id: uuid('id').primaryKey(),
    zoneId: uuid('zone_id').notNull().references(() => zones.id, { onDelete: 'restrict' }),
    version: integer('version').notNull(),
    name: varchar('name', { length: 120 }).notNull(),
    description: varchar('description', { length: 500 }),
    latitude: numeric('latitude', { precision: 11, scale: 8 }).notNull(),
    longitude: numeric('longitude', { precision: 12, scale: 8 }).notNull(),
    radiusMeters: numeric('radius_meters', { precision: 12, scale: 3 }).notNull(),
    enabled: boolean('enabled').notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true, precision: 3 }).notNull(),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('zone_version_number_unique').on(table.zoneId, table.version),
    uniqueIndex('zone_version_effective_unique').on(table.zoneId, table.effectiveFrom),
    uniqueIndex('zone_version_event_unique').on(table.eventId),
    index('zone_version_effective_idx').on(table.zoneId, table.effectiveFrom, table.version),
    check('zone_version_positive', sql`${table.version} > 0`),
    check('zone_latitude_range', sql`${table.latitude} between -90 and 90`),
    check('zone_longitude_range', sql`${table.longitude} between -180 and 180`),
    check('zone_radius_positive', sql`${table.radiusMeters} > 0`),
    check('zone_version_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const employeeZoneAssignmentEvents = pgTable(
  'employee_zone_assignment_events',
  {
    id: uuid('id').primaryKey(),
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    zoneId: uuid('zone_id').notNull().references(() => zones.id, { onDelete: 'restrict' }),
    action: zoneAssignmentActionEnum('action').notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true, precision: 3 }).notNull(),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('employee_zone_event_unique').on(table.eventId),
    uniqueIndex('employee_zone_effective_unique').on(table.employeeId, table.zoneId, table.effectiveFrom),
    index('employee_zone_effective_idx').on(table.employeeId, table.zoneId, table.effectiveFrom, table.recordedAt),
    check('employee_zone_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const settingsVersions = pgTable(
  'settings_versions',
  {
    id: uuid('id').primaryKey(),
    version: integer('version').notNull(),
    effectiveFromDate: date('effective_from_date', { mode: 'string' }).notNull(),
    entryLateMinutes: integer('entry_late_minutes').notNull(),
    exitEarlyMinutes: integer('exit_early_minutes').notNull(),
    cutoffGraceMinutes: integer('cutoff_grace_minutes').notNull(),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('settings_version_number_unique').on(table.version),
    uniqueIndex('settings_version_effective_unique').on(table.effectiveFromDate),
    uniqueIndex('settings_version_event_unique').on(table.eventId),
    index('settings_version_effective_idx').on(table.effectiveFromDate, table.version),
    check('settings_values_range', sql`${table.entryLateMinutes} between 0 and 1440 and ${table.exitEarlyMinutes} between 0 and 1440 and ${table.cutoffGraceMinutes} between 0 and 1440`),
    check('settings_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const whatsappSettingsVersions = pgTable(
  'whatsapp_settings_versions',
  {
    id: uuid('id').primaryKey(),
    version: integer('version').notNull(),
    effectiveFrom: timestamp('effective_from', { withTimezone: true, precision: 3 }).notNull(),
    conversationTtlSeconds: integer('conversation_ttl_seconds').notNull(),
    receiveToleranceSeconds: integer('receive_tolerance_seconds').notNull(),
    ...historicalColumns(),
  },
  (table) => [
    uniqueIndex('whatsapp_settings_version_number_unique').on(table.version),
    uniqueIndex('whatsapp_settings_effective_unique').on(table.effectiveFrom),
    uniqueIndex('whatsapp_settings_version_event_unique').on(table.eventId),
    index('whatsapp_settings_effective_idx').on(table.effectiveFrom, table.version),
    check('whatsapp_settings_values_range', sql`${table.conversationTtlSeconds} between 60 and 2592000 and ${table.receiveToleranceSeconds} between 60 and 2592000`),
    check('whatsapp_settings_hash_format', sql`${table.contentHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export const attendanceDays = pgTable(
  'attendance_days',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    workDate: date('work_date', { mode: 'string' }).notNull(),
    scheduleAssignmentId: uuid('schedule_assignment_id').notNull().references(() => employeeScheduleAssignments.id, { onDelete: 'restrict' }),
    scheduleAssignmentHash: varchar('schedule_assignment_hash', { length: 64 }).notNull(),
    scheduleVersionId: uuid('schedule_version_id').notNull().references(() => scheduleVersions.id, { onDelete: 'restrict' }),
    scheduleVersionHash: varchar('schedule_version_hash', { length: 64 }).notNull(),
    settingsVersionId: uuid('settings_version_id').notNull().references(() => settingsVersions.id, { onDelete: 'restrict' }),
    settingsVersionHash: varchar('settings_version_hash', { length: 64 }).notNull(),
    zoneId: uuid('zone_id').notNull().references(() => zones.id, { onDelete: 'restrict' }),
    scheduledStartAt: timestamp('scheduled_start_at', { withTimezone: true, precision: 3 }).notNull(),
    scheduledEndAt: timestamp('scheduled_end_at', { withTimezone: true, precision: 3 }).notNull(),
    cutoffAt: timestamp('cutoff_at', { withTimezone: true, precision: 3 }).notNull(),
    status: attendanceDayStatusEnum('status').notNull().default('OPEN'),
    operationalState: attendanceOperationalStateEnum('operational_state').notNull().default('OUTSIDE'),
    revision: integer('revision').notNull().default(0),
    openedAt: timestamp('opened_at', { withTimezone: true, precision: 3 }).notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true, precision: 3 }),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('attendance_days_employee_date_unique').on(table.employeeId, table.workDate),
    index('attendance_days_employee_date_idx').on(table.employeeId, table.workDate),
    index('attendance_days_open_cutoff_idx').on(table.status, table.cutoffAt),
    check('attendance_days_schedule_order', sql`${table.scheduledEndAt} > ${table.scheduledStartAt}`),
    check('attendance_days_cutoff_order', sql`${table.cutoffAt} >= ${table.scheduledEndAt}`),
    check('attendance_days_revision_nonnegative', sql`${table.revision} >= 0`),
    check('attendance_days_hashes_format', sql`${table.scheduleAssignmentHash} ~ '^[0-9a-f]{64}$' and ${table.scheduleVersionHash} ~ '^[0-9a-f]{64}$' and ${table.settingsVersionHash} ~ '^[0-9a-f]{64}$'`),
    check('attendance_days_closed_consistency', sql`(${table.status} = 'OPEN' and ${table.closedAt} is null) or (${table.status} <> 'OPEN' and ${table.closedAt} is not null)`),
  ],
);

export const attendanceMovements = pgTable(
  'attendance_movements',
  {
    id: uuid('id').primaryKey(),
    attendanceDayId: uuid('attendance_day_id').notNull().references(() => attendanceDays.id, { onDelete: 'restrict' }),
    eventId: uuid('event_id').notNull().references(() => integrityEvents.eventId, { onDelete: 'restrict' }),
    movementType: attendanceMovementTypeEnum('movement_type').notNull(),
    effectiveAt: timestamp('effective_at', { withTimezone: true, precision: 3 }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true, precision: 3 }).notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true, precision: 3 }).notNull(),
    reason: varchar('reason', { length: 500 }),
    latitude: numeric('latitude', { precision: 11, scale: 8 }).notNull(),
    longitude: numeric('longitude', { precision: 12, scale: 8 }).notNull(),
    distanceMeters: numeric('distance_meters', { precision: 14, scale: 3 }).notNull(),
    zoneId: uuid('zone_id').notNull().references(() => zones.id, { onDelete: 'restrict' }),
    zoneVersionId: uuid('zone_version_id').notNull().references(() => zoneVersions.id, { onDelete: 'restrict' }),
    zoneVersionHash: varchar('zone_version_hash', { length: 64 }).notNull(),
    zoneAssignmentId: uuid('zone_assignment_id').notNull().references(() => employeeZoneAssignmentEvents.id, { onDelete: 'restrict' }),
    zoneAssignmentHash: varchar('zone_assignment_hash', { length: 64 }).notNull(),
    employeeStatusVersionId: uuid('employee_status_version_id').notNull().references(() => employeeStatusVersions.id, { onDelete: 'restrict' }),
    employeeStatusVersionHash: varchar('employee_status_version_hash', { length: 64 }).notNull(),
    classification: attendanceClassificationEnum('classification'),
    source: integritySourceEnum('source').notNull(),
    idempotencyKey: varchar('idempotency_key', { length: 180 }),
  },
  (table) => [
    uniqueIndex('attendance_movements_event_unique').on(table.eventId),
    uniqueIndex('attendance_movements_idempotency_unique').on(table.idempotencyKey),
    index('attendance_movements_day_effective_idx').on(table.attendanceDayId, table.effectiveAt, table.recordedAt),
    check('attendance_movements_coordinates', sql`${table.latitude} between -90 and 90 and ${table.longitude} between -180 and 180 and ${table.distanceMeters} >= 0`),
    check('attendance_movements_hashes_format', sql`${table.zoneVersionHash} ~ '^[0-9a-f]{64}$' and ${table.zoneAssignmentHash} ~ '^[0-9a-f]{64}$' and ${table.employeeStatusVersionHash} ~ '^[0-9a-f]{64}$'`),
    check('attendance_movements_reason', sql`${table.movementType} <> 'TEMPORARY_EXIT' or nullif(trim(${table.reason}), '') is not null`),
  ],
);

export const attendanceEventRefs = pgTable(
  'attendance_event_refs',
  {
    eventId: uuid('event_id').primaryKey().references(() => integrityEvents.eventId, { onDelete: 'restrict' }),
    attendanceDayId: uuid('attendance_day_id').notNull().references(() => attendanceDays.id, { onDelete: 'restrict' }),
    movementId: uuid('movement_id').references(() => attendanceMovements.id, { onDelete: 'restrict' }),
    eventKind: varchar('event_kind', { length: 40 }).notNull(),
    effectiveAt: timestamp('effective_at', { withTimezone: true, precision: 3 }).notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true, precision: 3 }).notNull(),
  },
  (table) => [
    uniqueIndex('attendance_event_refs_movement_unique').on(table.movementId),
    index('attendance_event_refs_day_idx').on(table.attendanceDayId, table.recordedAt),
    check('attendance_event_refs_kind', sql`${table.eventKind} in ('MOVEMENT', 'AUTO_CLOSE')`),
  ],
);

export const attendanceInterventions = pgTable(
  'attendance_interventions',
  {
    id: uuid('id').primaryKey(),
    eventId: uuid('event_id').notNull().references(() => integrityEvents.eventId, { onDelete: 'restrict' }),
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    attendanceDayId: uuid('attendance_day_id').references(() => attendanceDays.id, { onDelete: 'restrict' }),
    targetMovementId: uuid('target_movement_id'),
    action: attendanceInterventionActionEnum('action').notNull(),
    scope: attendanceInterventionScopeEnum('scope').notNull(),
    workDate: date('work_date', { mode: 'string' }).notNull(),
    reason: varchar('reason', { length: 1000 }).notNull(),
    operationData: jsonb('operation_data').$type<Record<string, unknown>>().notNull(),
    actorUserId: uuid('actor_user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    recordedAt: timestamp('recorded_at', { withTimezone: true, precision: 3 }).notNull(),
    revision: integer('revision').notNull(),
  },
  (table) => [
    uniqueIndex('attendance_interventions_event_unique').on(table.eventId),
    uniqueIndex('attendance_interventions_revision_unique').on(table.employeeId, table.workDate, table.revision),
    index('attendance_interventions_history_idx').on(table.employeeId, table.workDate, table.revision),
    index('attendance_interventions_day_idx').on(table.attendanceDayId),
    check('attendance_interventions_reason_required', sql`nullif(trim(${table.reason}), '') is not null`),
    check('attendance_interventions_revision_positive', sql`${table.revision} > 0`),
    check('attendance_interventions_target_consistency', sql`(${table.scope} = 'DAY' and ${table.targetMovementId} is null) or (${table.scope} = 'MOVEMENT' and (${table.action} = 'COMPLETE' or ${table.targetMovementId} is not null))`),
  ],
);

export const attendanceEffectiveProjections = pgTable(
  'attendance_effective_projections',
  {
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    workDate: date('work_date', { mode: 'string' }).notNull(),
    originalDayId: uuid('original_day_id').references(() => attendanceDays.id, { onDelete: 'restrict' }),
    latestInterventionId: uuid('latest_intervention_id').notNull().references(() => attendanceInterventions.id, { onDelete: 'restrict' }),
    revision: integer('revision').notNull(),
    projection: jsonb('projection').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.employeeId, table.workDate] }),
    uniqueIndex('attendance_effective_original_day_unique').on(table.originalDayId),
    index('attendance_effective_history_idx').on(table.employeeId, table.workDate),
    check('attendance_effective_revision_positive', sql`${table.revision} > 0`),
  ],
);

export const whatsappConversations = pgTable(
  'whatsapp_conversations',
  {
    phoneE164: varchar('phone_e164', { length: 16 }).primaryKey(),
    employeeId: uuid('employee_id').notNull().references(() => employees.id, { onDelete: 'restrict' }),
    state: whatsappConversationStateEnum('state').notNull().default('IDLE'),
    pendingMovement: attendanceMovementTypeEnum('pending_movement'),
    pendingReason: varchar('pending_reason', { length: 500 }),
    requestNonce: uuid('request_nonce'),
    requestMessageId: varchar('request_message_id', { length: 180 }),
    expiresAt: timestamp('expires_at', { withTimezone: true, precision: 3 }).notNull(),
    lastInboundAt: timestamp('last_inbound_at', { withTimezone: true, precision: 3 }).notNull(),
    version: integer('version').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index('whatsapp_conversations_employee_idx').on(table.employeeId),
    index('whatsapp_conversations_expiry_idx').on(table.expiresAt),
    check('whatsapp_conversations_phone_format', sql`${table.phoneE164} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('whatsapp_conversations_version_nonnegative', sql`${table.version} >= 0`),
    check('whatsapp_conversations_pending_consistency', sql`(${table.state} in ('IDLE','AWAITING_ACTION') and ${table.pendingMovement} is null and ${table.pendingReason} is null) or (${table.state} = 'AWAITING_REASON' and ${table.pendingMovement} = 'TEMPORARY_EXIT' and ${table.pendingReason} is null) or (${table.state} = 'AWAITING_LOCATION' and ${table.pendingMovement} is not null)`),
  ],
);

export const whatsappInbox = pgTable(
  'whatsapp_inbox',
  {
    messageId: varchar('message_id', { length: 180 }).primaryKey(),
    senderPhone: varchar('sender_phone', { length: 16 }).notNull(),
    messageAt: timestamp('message_at', { withTimezone: true, precision: 3 }).notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    messageType: varchar('message_type', { length: 32 }).notNull(),
    normalizedPayload: jsonb('normalized_payload').$type<Record<string, unknown>>().notNull(),
    state: whatsappTaskStateEnum('state').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    leaseUntil: timestamp('lease_until', { withTimezone: true, precision: 3 }),
    completedAt: timestamp('completed_at', { withTimezone: true, precision: 3 }),
    errorCode: varchar('error_code', { length: 80 }),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    index('whatsapp_inbox_due_idx').on(table.state, table.nextAttemptAt),
    index('whatsapp_inbox_sender_time_idx').on(table.senderPhone, table.messageAt),
    check('whatsapp_inbox_phone_format', sql`${table.senderPhone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('whatsapp_inbox_type_supported', sql`${table.messageType} in ('TEXT','BUTTON','LOCATION','UNKNOWN')`),
    check('whatsapp_inbox_attempts_nonnegative', sql`${table.attempts} >= 0`),
  ],
);

export const whatsappOutbox = pgTable(
  'whatsapp_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    dedupKey: varchar('dedup_key', { length: 220 }).notNull(),
    recipientPhone: varchar('recipient_phone', { length: 16 }).notNull(),
    messageType: whatsappOutboxTypeEnum('message_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    state: whatsappTaskStateEnum('state').notNull().default('PENDING'),
    attempts: integer('attempts').notNull().default(0),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    leaseUntil: timestamp('lease_until', { withTimezone: true, precision: 3 }),
    providerMessageId: varchar('provider_message_id', { length: 180 }),
    sentAt: timestamp('sent_at', { withTimezone: true, precision: 3 }),
    lastErrorCode: varchar('last_error_code', { length: 80 }),
    deliveryStatus: varchar('delivery_status', { length: 32 }),
    deliveryUpdatedAt: timestamp('delivery_updated_at', { withTimezone: true, precision: 3 }),
    providerErrorCode: varchar('provider_error_code', { length: 80 }),
    createdAt: timestamp('created_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, precision: 3 }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('whatsapp_outbox_dedup_unique').on(table.dedupKey),
    uniqueIndex('whatsapp_outbox_provider_message_unique').on(table.providerMessageId),
    index('whatsapp_outbox_due_idx').on(table.state, table.nextAttemptAt),
    check('whatsapp_outbox_phone_format', sql`${table.recipientPhone} ~ '^\\+[1-9][0-9]{7,14}$'`),
    check('whatsapp_outbox_attempts_nonnegative', sql`${table.attempts} >= 0`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export const auditExports = pgTable('audit_exports', {
  id: uuid('id').primaryKey(),
  auditorId: uuid('auditor_id').notNull().references(()=>users.id),
  createdAt: timestamp('created_at',{withTimezone:true,precision:3}).notNull(),
  filters: jsonb('filters').notNull(),
  scope: jsonb('scope').notNull(),
  sequenceFrom: bigint('sequence_from',{mode:'bigint'}),
  sequenceTo: bigint('sequence_to',{mode:'bigint'}),
  eventCount: bigint('event_count',{mode:'bigint'}),
  packageHash: text('package_hash'),
  status: text('status').notNull(),
}, t=>[check('export_result',sql`(${t.status}='FAILED' and ${t.packageHash} is null) or
  (${t.status}='GENERATED' and ${t.packageHash} is not null and ${t.packageHash} ~ '^[0-9a-f]{64}$' and ${t.eventCount} is not null)`)]);
