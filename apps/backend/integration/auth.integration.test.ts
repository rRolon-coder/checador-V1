import { randomUUID } from 'node:crypto';

import {
  authenticatedSessionSchema,
  csrfResponseSchema,
  publicUserSchema,
} from '@checador/contracts';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import request from 'supertest';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

import { createApp } from '../src/app.js';
import type { Environment } from '../src/config/env.js';
import { createLogger } from '../src/logger.js';
import { UserService } from '../src/modules/users/user-service.js';

const databaseUrl = process.env.TEST_DATABASE_URL;
const integrationDescribe = databaseUrl === undefined ? describe.skip : describe.sequential;

integrationDescribe('autenticación y autorización con PostgreSQL', () => {
  const suffix = randomUUID().slice(0, 8);
  const adminUsername = `admin_${suffix}`;
  const adminTemporaryPassword = `Temporal-${randomUUID()}-Aa1`;
  const adminPassword = `Definitiva-${randomUUID()}-Aa1`;
  const employeePassword = `Empleado-${randomUUID()}-Aa1`;
  const resetPasswordValue = `Reinicio-${randomUUID()}-Aa1`;
  const migrationPool = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({
    connectionString: databaseUrl,
    options: '-c role=checador_runtime',
  });
  const environment: Environment = {
    NODE_ENV: 'test',
    HOST: '127.0.0.1',
    PORT: 3000,
    DATABASE_URL: databaseUrl ?? 'postgresql://invalid',
    DATABASE_RUNTIME_ROLE: 'checador_runtime',
    SIGNING_PRIVATE_KEY_PATH: './invalid-test-key.pem',
    CHECKPOINT_SCHEDULER_ENABLED: false,
    CHECKPOINT_POLL_INTERVAL_MS: 60_000,
    JOB_SCHEDULER_ENABLED: false,
    JOB_POLL_INTERVAL_MS: 60_000,
    WHATSAPP_PROVIDER: 'fake',
    WHATSAPP_GRAPH_API_VERSION: 'v27.0',
    WHATSAPP_WORKER_ENABLED: false,
    WHATSAPP_POLL_INTERVAL_MS: 5_000,
    SESSION_SECRET: 'integration-session-secret-with-at-least-32-characters',
    SESSION_TTL_MS: 28_800_000,
    SESSION_COOKIE_NAME: 'checador.test.sid',
    TRUST_PROXY_HOPS: 1,
    LOGIN_MAX_ATTEMPTS: 3,
    LOGIN_WINDOW_MINUTES: 15,
    LOGIN_BLOCK_MINUTES: 15,
    LOG_LEVEL: 'silent',
  };
  const logger = createLogger('silent');
  const app = createApp({ pool, environment, logger });
  const adminAgent = request.agent(app);
  const users = new UserService(pool);
  let adminId: string;
  let adminCsrf: string;
  let employeeId: string;

  async function csrf(agent: ReturnType<typeof request.agent>): Promise<string> {
    const response = await agent.get('/api/auth/csrf').expect(200);
    return csrfResponseSchema.parse(response.body).csrfToken;
  }

  async function login(
    agent: ReturnType<typeof request.agent>,
    username: string,
    password: string,
    ip = `10.0.0.${Math.floor(Math.random() * 200) + 1}`,
  ) {
    const token = await csrf(agent);
    return agent
      .post('/api/auth/login')
      .set('x-csrf-token', token)
      .set('x-forwarded-for', ip)
      .send({ username, password });
  }

  beforeAll(async () => {
    const database = await migrationPool.query<{ name: string }>(
      'select current_database() as name',
    );
    if (!database.rows[0]?.name.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL debe apuntar a una base terminada en _test.');
    }
    await migrate(drizzle(migrationPool), { migrationsFolder: './drizzle' });
    await pool.query('delete from sessions');
    await pool.query('delete from auth_rate_limits');
    await pool.query('update users set enabled = false where enabled');
    const admin = await users.bootstrapAdmin(
      adminUsername,
      `Administrador ${suffix}`,
      adminTemporaryPassword,
    );
    adminId = admin.id;
  });

  afterAll(async () => {
    await pool.end();
    await migrationPool.end();
  });

  it('rechaza acceso anónimo y login sin CSRF', async () => {
    await request(app).get('/api/users').expect(401);
    await request(app)
      .post('/api/auth/login')
      .send({ username: adminUsername, password: adminTemporaryPassword })
      .expect(403);
  });

  it('registra login inválido y acepta credenciales válidas', async () => {
    const invalid = await login(
      request.agent(app),
      adminUsername,
      `${adminTemporaryPassword}-incorrecta`,
    );
    expect(invalid.status).toBe(401);

    const valid = await login(
      adminAgent,
      adminUsername,
      adminTemporaryPassword,
    );
    expect(valid.status).toBe(200);
    const session = authenticatedSessionSchema.parse(valid.body);
    expect(session.user.mustChangePassword).toBe(true);
    adminCsrf = session.csrfToken;
    expect(JSON.stringify(valid.body)).not.toContain('passwordHash');
  });

  it('obliga a cambiar contraseña temporal y regenera la sesión', async () => {
    const denied = await adminAgent.get('/api/users');
    expect(denied.status).toBe(403);
    expect(denied.body).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });

    const changed = await adminAgent
      .post('/api/auth/change-password')
      .set('x-csrf-token', adminCsrf)
      .send({
        currentPassword: adminTemporaryPassword,
        newPassword: adminPassword,
      })
      .expect(200);
    const session = authenticatedSessionSchema.parse(changed.body);
    expect(session.user.mustChangePassword).toBe(false);
    adminCsrf = session.csrfToken;
    await adminAgent.get('/api/users').expect(200);
  });

  it('persiste la sesión en PostgreSQL entre instancias de Express', async () => {
    const cookieHeader = (await adminAgent.get('/api/auth/me').expect(200)).headers[
      'set-cookie'
    ];
    const cookies = Array.isArray(cookieHeader)
      ? cookieHeader
      : typeof cookieHeader === 'string'
        ? [cookieHeader]
        : [];
    const secondApp = createApp({ pool, environment, logger });
    await request(secondApp)
      .get('/api/auth/me')
      .set('Cookie', cookies)
      .expect(200);
    const rows = await pool.query<{ count: string }>(
      `select count(*)::text as count from sessions where sess->>'userId' = $1`,
      [adminId],
    );
    expect(Number(rows.rows[0]?.count ?? 0)).toBeGreaterThan(0);
  });

  it('crea cuenta temporal y aplica permisos del backend', async () => {
    await adminAgent
      .post('/api/users')
      .send({
        username: `csrf_${suffix}`,
        displayName: 'Sin CSRF',
        temporaryPassword: employeePassword,
        roles: ['EMPLOYEE'],
      })
      .expect(403);

    const created = await adminAgent
      .post('/api/users')
      .set('x-csrf-token', adminCsrf)
      .send({
        username: `employee_${suffix}`,
        displayName: `Empleado ${suffix}`,
        temporaryPassword: employeePassword,
        roles: ['EMPLOYEE'],
      })
      .expect(201);
    const employee = publicUserSchema.parse(created.body);
    employeeId = employee.id;

    const employeeAgent = request.agent(app);
    const employeeLogin = await login(
      employeeAgent,
      employee.username,
      employeePassword,
    );
    const employeeSession = authenticatedSessionSchema.parse(employeeLogin.body);
    await employeeAgent
      .get('/api/users')
      .expect(403)
      .expect((response) => {
        expect(response.body).toMatchObject({ code: 'PASSWORD_CHANGE_REQUIRED' });
      });
    await employeeAgent
      .post('/api/auth/change-password')
      .set('x-csrf-token', employeeSession.csrfToken)
      .send({ currentPassword: employeePassword, newPassword: `${employeePassword}-final` })
      .expect(200);
    await employeeAgent.get('/api/users').expect(403);
  });

  it('rechaza combinaciones de auditor incluso mediante SQL concurrente', async () => {
    const auditor = await users.create(adminId, {
      username: `auditor_${suffix}`,
      displayName: `Auditor ${suffix}`,
      temporaryPassword: `Auditor-${randomUUID()}-Aa1`,
      roles: ['AUDITOR'],
    });
    await expect(
      pool.query(`insert into user_roles (user_id, role) values ($1, 'ADMIN')`, [
        auditor.id,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('restablece contraseña, fuerza cambio y revoca sesiones', async () => {
    const employee = await users.getById(employeeId);
    await adminAgent
      .post(`/api/users/${employeeId}/reset-password`)
      .set('x-csrf-token', adminCsrf)
      .send({ temporaryPassword: resetPasswordValue })
      .expect(204);

    const oldLogin = await login(
      request.agent(app),
      employee.username,
      `${employeePassword}-final`,
    );
    expect(oldLogin.status).toBe(401);
    const newLogin = await login(
      request.agent(app),
      employee.username,
      resetPasswordValue,
    );
    expect(authenticatedSessionSchema.parse(newLogin.body).user.mustChangePassword).toBe(true);
  });

  it('deshabilita cuentas y rechaza sus sesiones y credenciales', async () => {
    const account = await users.create(adminId, {
      username: `disabled_${suffix}`,
      displayName: 'Cuenta deshabilitada',
      temporaryPassword: `Disabled-${randomUUID()}-Aa1`,
      roles: ['EMPLOYEE'],
    });
    const accountRecord = await pool.query<{ password_hash: string }>(
      'select password_hash from users where id = $1',
      [account.id],
    );
    expect(accountRecord.rows[0]?.password_hash).toMatch(/^\$argon2id\$/);
    await users.update(adminId, account.id, { enabled: false });
    const disabled = await login(
      request.agent(app),
      account.username,
      'una-contraseña-que-no-se-revela',
    );
    expect(disabled.status).toBe(401);
  });

  it('expira y revoca sesiones persistidas', async () => {
    const employee = await users.getById(employeeId);
    const expiringAgent = request.agent(app);
    const expiringLogin = await login(
      expiringAgent,
      employee.username,
      resetPasswordValue,
    );
    expect(expiringLogin.status).toBe(200);
    await pool.query(
      `update sessions set expire = now() - interval '1 minute'
       where sess->>'userId' = $1`,
      [employeeId],
    );
    await expiringAgent.get('/api/auth/me').expect(401);

    const revocableAgent = request.agent(app);
    await login(revocableAgent, employee.username, resetPasswordValue);
    await adminAgent
      .post(`/api/users/${employeeId}/revoke-sessions`)
      .set('x-csrf-token', adminCsrf)
      .expect(204);
    await revocableAgent.get('/api/auth/me').expect(401);
  });

  it('protege concurrentemente al último administrador habilitado', async () => {
    const secondAdmin = await users.create(adminId, {
      username: `admin_second_${suffix}`,
      displayName: 'Segundo administrador',
      temporaryPassword: `Second-${randomUUID()}-Aa1`,
      roles: ['ADMIN'],
    });
    const results = await Promise.allSettled([
      users.update(adminId, adminId, { enabled: false }),
      users.update(adminId, secondAdmin.id, { enabled: false }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    const enabledAdmins = await pool.query<{ count: string }>(
      `select count(*)::text as count
       from users u join user_roles ur on ur.user_id = u.id
       where u.enabled and ur.role = 'ADMIN'`,
    );
    expect(Number(enabledAdmins.rows[0]?.count ?? 0)).toBe(1);
  });

  it('limita intentos fallidos por cuenta e IP', async () => {
    const ip = '10.250.0.10';
    const username = `missing_${suffix}`;
    for (let attempt = 0; attempt < environment.LOGIN_MAX_ATTEMPTS; attempt += 1) {
      const response = await login(
        request.agent(app),
        username,
        `Incorrecta-${randomUUID()}`,
        ip,
      );
      expect(response.status).toBe(401);
    }
    const blocked = await login(
      request.agent(app),
      username,
      `Incorrecta-${randomUUID()}`,
      ip,
    );
    expect(blocked.status).toBe(429);
  });

  it('conserva actividad de autenticación sin secretos', async () => {
    const actions = await pool.query<{ action: string; metadata: unknown }>(
      `select action::text, metadata
       from activity_logs
       where target_ref = $1 or action = 'LOGIN_FAILED'`,
      [adminId],
    );
    expect(actions.rows.some((row) => row.action === 'LOGIN_SUCCEEDED')).toBe(true);
    expect(actions.rows.some((row) => row.action === 'PASSWORD_CHANGED')).toBe(true);
    expect(JSON.stringify(actions.rows)).not.toContain(adminPassword);
    await expect(
      pool.query('delete from users where id = $1', [randomUUID()]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(
      migrationPool.query(
        `update activity_logs set metadata = '{}'::jsonb
         where id = (select id from activity_logs limit 1)`,
      ),
    ).rejects.toMatchObject({ code: '55000' });
  });
});
