import { randomUUID } from 'node:crypto';

import { Temporal } from '@js-temporal/polyfill';
import {
  employeeConfigurationSnapshotSchema,
  employeeDetailSchema,
  employeePhoneHistoryResponseSchema,
  employeeStatusHistoryResponseSchema,
  employeeStatusVersionSchema,
  employeeSummarySchema,
  type ChangeEmployeeStatusRequest,
  type CreateEmployeeRequest,
  type EmployeeDetail,
  type EmployeeListQuery,
  type EmployeeStatus,
  type EmployeeSummary,
  type UpdateEmployeeRequest,
} from '@checador/contracts';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { ApiError } from '../../shared/errors.js';
import { recordActivity } from '../activity/activity.js';
import type { IntegrityEventService } from '../integrity/event-service.js';
import { formatLocalDate,getInstallationTimezone, isPgError, prepareHistoricalVersion } from '../phase3/historical.js';

interface EmployeeRow extends QueryResultRow {
  hire_date: string | null; social_security_number?: string | null;
  id: string; employee_number: string; full_name: string; user_id: string | null;
  status: EmployeeStatus; phone_e164: string | null; created_at: Date; updated_at: Date;
}
interface SnapshotRow extends QueryResultRow { id:string;employeeId:string;previousStatus?:EmployeeStatus|null;status?:EmployeeStatus;reason?:string|null;phoneE164?:string;action?:string;effectiveFrom?:Date;suspensionEndDate?:string|Date|null;recordedAt?:Date;actorId?:string|null;contentHash:string;scheduleId?:string|null; }
interface AuthorizedZoneRow extends QueryResultRow { assignment_id:string;assignment_hash:string;zone_id:string;version_id:string;name:string;latitude:string;longitude:string;radius_meters:string; }

function employeeSelect(includeNss = false) {
  return `
  select e.id, to_char(e.hire_date, 'YYYY-MM-DD') as hire_date, ${includeNss ? 'e.social_security_number,' : ''} e.employee_number, e.full_name, e.user_id, e.created_at, e.updated_at,
    coalesce((select es.status::text from employee_status_versions es
      where es.employee_id=e.id and es.effective_from <= now()
      order by es.effective_from desc, es.recorded_at desc, es.id desc limit 1), 'ACTIVE') as status,
    (select ap.phone_e164 from active_phone_bindings ap where ap.employee_id=e.id) as phone_e164
  from employees e`;
}

function mapEmployee(row: EmployeeRow): EmployeeSummary {
  return employeeSummarySchema.parse({
    id: row.id, hireDate: row.hire_date, employeeNumber: row.employee_number, fullName: row.full_name,
    userId: row.user_id, status: row.status, phoneE164: row.phone_e164,
    createdAt: row.created_at.toISOString(), updatedAt: row.updated_at.toISOString(),
  });
}

export function normalizeEmployeePhone(rawPhone:string):string{
  const compact=rawPhone.replace(/[\s()-]/g,'');
  const canonicalCandidate=/^\+521\d{10}$/.test(compact)
    ? `+52${compact.slice(4)}`
    : rawPhone;
  const parsed=parsePhoneNumberFromString(canonicalCandidate,'MX');
  if(!parsed?.isValid()) throw new ApiError(400,'INVALID_PHONE','El número telefónico no es válido.');
  return parsed.number;
}

async function findEmployee(database: Pool | PoolClient, employeeId: string, lock = false, includeNss = false): Promise<EmployeeRow | null> {
  const result = await database.query<EmployeeRow>(`${employeeSelect(includeNss)} where e.id=$1 ${lock ? 'for update of e' : ''}`, [employeeId]);
  return result.rows[0] ?? null;
}

function employeeWriteError(error: unknown) {
  if (isPgError(error, '23505')) {
    if (error instanceof Error && 'constraint' in error && error.constraint === 'employees_nss_unique') {
      return new ApiError(409, 'EMPLOYEE_NSS_CONFLICT', 'El NSS ya está registrado.');
    }
    return new ApiError(409, 'EMPLOYEE_CONFLICT', 'El número de trabajador o la cuenta ya están vinculados.');
  }
  return error;
}

export class EmployeeService {
  constructor(private readonly pool: Pool, private readonly integrity: IntegrityEventService) {}

  async list(query: EmployeeListQuery) {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (query.search) {
      values.push(`%${query.search}%`);
      conditions.push(`(e.employee_number ilike $${values.length} or e.full_name ilike $${values.length})`);
    }
    if (query.status) {
      values.push(query.status);
      conditions.push(`coalesce((select es.status::text from employee_status_versions es where es.employee_id=e.id and es.effective_from <= now() order by es.effective_from desc, es.recorded_at desc, es.id desc limit 1), 'ACTIVE') = $${values.length}`);
    }
    const where = conditions.length === 0 ? '' : `where ${conditions.join(' and ')}`;
    const count = await this.pool.query<{ total: string }>(`select count(*)::text total from employees e ${where}`, values);
    values.push(query.pageSize, (query.page - 1) * query.pageSize);
    const rows = await this.pool.query<EmployeeRow>(`${employeeSelect()} ${where} order by e.employee_number limit $${values.length - 1} offset $${values.length}`, values);
    return { items: rows.rows.map(mapEmployee), page: query.page, pageSize: query.pageSize, total: Number(count.rows[0]?.total ?? 0) };
  }

  async get(employeeId: string, includeNss = false): Promise<EmployeeDetail> {
    const row = await findEmployee(this.pool, employeeId, false, includeNss);
    if (!row) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'El trabajador no existe.');
    const schedule = await this.pool.query<{ schedule_id: string; version_id: string; name: string }>(`
      with assignment as (
        select * from employee_schedule_assignments where employee_id=$1 and effective_from_date <= (now() at time zone (select timezone from installation limit 1))::date
        order by effective_from_date desc, recorded_at desc, id desc limit 1
      ) select a.schedule_id, sv.id version_id, sv.name from assignment a
      join lateral (select * from schedule_versions where schedule_id=a.schedule_id and enabled and effective_from_date <= (now() at time zone (select timezone from installation limit 1))::date order by effective_from_date desc, version desc limit 1) sv on true
      where a.action='ASSIGN'`, [employeeId]);
    const zones = await this.getAuthorizedZones(employeeId, new Date());
    return employeeDetailSchema.parse({ ...mapEmployee(row), ...(includeNss ? { socialSecurityNumber: row.social_security_number } : {}), currentSchedule: schedule.rows[0] ? { scheduleId: schedule.rows[0].schedule_id, versionId: schedule.rows[0].version_id, name: schedule.rows[0].name } : null, authorizedZones: zones.map((zone) => ({ zoneId: zone.zoneId, versionId: zone.versionId, name: zone.name })) });
  }

  async create(actorId: string, input: CreateEmployeeRequest): Promise<EmployeeDetail> {
    const employeeId = randomUUID();
    const statusId = randomUUID();
    const effectiveFrom = new Date().toISOString();
    const statusContent = { employeeId, previousStatus: null, status: 'ACTIVE', reason: null, suspensionEndDate: null };
    const version = prepareHistoricalVersion('EMPLOYEE_STATUS', statusId, effectiveFrom, statusContent);
    try {
      await this.integrity.append({
        eventType: 'EMPLOYEE_CREATED', employeeId: null, effectiveAt: new Date(effectiveFrom),
        actor: { type: 'USER', userId: actorId }, source: 'ADMIN',
        references: [{ type: 'EMPLOYEE', id: employeeId, hash: null }, { type: 'EMPLOYEE_STATUS_VERSION', id: statusId, hash: version.contentHash }],
        data: { employeeNumber: input.employeeNumber },
      }, async (client, event) => {
        if (input.userId) await this.assertLinkableAccount(client, input.userId);
        await client.query(`insert into employees (id,user_id,employee_number,full_name,hire_date,social_security_number) values ($1,$2,$3,$4,$5,$6)`,
          [employeeId, input.userId ?? null, input.employeeNumber, input.fullName, input.hireDate ?? null, input.socialSecurityNumber ?? null]);
        await client.query(`insert into employee_status_versions
          (id,employee_id,previous_status,status,reason,effective_from,suspension_end_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id)
          values ($1,$2,null,'ACTIVE',null,$3,null,$4,$5,$6::jsonb,$7,$8,$9)`,
          [statusId, employeeId, effectiveFrom, event.payload.recordedAt, actorId, JSON.stringify(version.content), version.canonicalContent, version.contentHash, event.payload.eventId]);
        await recordActivity(client, { actorId, action: 'EMPLOYEE_CREATED', targetRef: employeeId, metadata: { employeeNumber: input.employeeNumber } });
      });
      return await this.get(employeeId, true);
    } catch (error) {
      throw employeeWriteError(error);
    }
  }

  async update(actorId: string, employeeId: string, input: UpdateEmployeeRequest): Promise<EmployeeDetail> {
    await this.integrity.append({ eventType: 'EMPLOYEE_UPDATED', employeeId, actor: { type: 'USER', userId: actorId }, source: 'ADMIN', references: [{ type: 'EMPLOYEE', id: employeeId, hash: null }], data: { fields: Object.keys(input) } }, async (client) => {
      if (!(await findEmployee(client, employeeId, true))) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'El trabajador no existe.');
      await client.query(`update employees set employee_number=coalesce($2,employee_number), full_name=coalesce($3,full_name),
        hire_date=case when $4 then $5::date else hire_date end,
        social_security_number=case when $6 then $7::varchar else social_security_number end,
        updated_at=now() where id=$1`, [employeeId, input.employeeNumber ?? null, input.fullName ?? null,
        input.hireDate !== undefined, input.hireDate ?? null,
        input.socialSecurityNumber !== undefined, input.socialSecurityNumber ?? null]);
      await recordActivity(client, { actorId, action: 'EMPLOYEE_UPDATED', targetRef: employeeId, metadata: { fields: Object.keys(input) } });
    }).catch((error: unknown) => { throw employeeWriteError(error); });
    return this.get(employeeId, true);
  }

  private async assertLinkableAccount(client: PoolClient, userId: string): Promise<void> {
    const account = await client.query<{ enabled: boolean; roles: string[] }>(`select u.enabled, array_agg(ur.role::text order by ur.role::text) roles from users u join user_roles ur on ur.user_id=u.id where u.id=$1 group by u.id`, [userId]);
    const row = account.rows[0];
    if (!row) throw new ApiError(404, 'USER_NOT_FOUND', 'La cuenta no existe.');
    if (!row.roles.includes('EMPLOYEE') || row.roles.includes('AUDITOR')) throw new ApiError(409, 'ACCOUNT_NOT_LINKABLE', 'La cuenta debe tener rol EMPLOYEE y no puede ser AUDITOR.');
  }

  async linkAccount(actorId: string, employeeId: string, userId: string | null): Promise<EmployeeDetail> {
    await this.integrity.append({ eventType: userId ? 'EMPLOYEE_ACCOUNT_LINKED' : 'EMPLOYEE_ACCOUNT_UNLINKED', employeeId, actor: { type: 'USER', userId: actorId }, source: 'ADMIN', references: [{ type: 'EMPLOYEE', id: employeeId, hash: null }, ...(userId ? [{ type: 'USER', id: userId, hash: null }] : [])], data: {} }, async (client) => {
      if (!(await findEmployee(client, employeeId, true))) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'El trabajador no existe.');
      if (userId) await this.assertLinkableAccount(client, userId);
      await client.query('update employees set user_id=$2,updated_at=now() where id=$1', [employeeId, userId]);
      await recordActivity(client, { actorId, action: 'EMPLOYEE_ACCOUNT_LINKED', targetRef: employeeId, metadata: { linked: userId !== null } });
    });
    return this.get(employeeId);
  }

  async getStatusHistory(employeeId: string) {
    await this.assertExists(employeeId);
    const result = await this.pool.query(`select id,employee_id "employeeId",previous_status "previousStatus",status,reason,effective_from "effectiveFrom",suspension_end_date "suspensionEndDate",recorded_at "recordedAt",actor_id "actorId",content_hash "contentHash" from employee_status_versions where employee_id=$1 order by effective_from desc,recorded_at desc`, [employeeId]);
    return employeeStatusHistoryResponseSchema.parse({ items: result.rows.map((row: Record<string, unknown>) => ({ ...row, suspensionEndDate:formatLocalDate((row.suspensionEndDate as Date|string|null)??null),effectiveFrom: (row.effectiveFrom as Date).toISOString(), recordedAt: (row.recordedAt as Date).toISOString() })) });
  }

  async getStatusAt(employeeId:string,at:Date){
    await this.assertExists(employeeId);
    const result=await this.pool.query<SnapshotRow>(`select id,employee_id "employeeId",previous_status "previousStatus",status,reason,effective_from "effectiveFrom",suspension_end_date "suspensionEndDate",recorded_at "recordedAt",actor_id "actorId",content_hash "contentHash" from employee_status_versions where employee_id=$1 and effective_from<=$2 order by effective_from desc,recorded_at desc,id desc limit 1`,[employeeId,at]);
    const row=result.rows[0];
    if(!row)return null;
    return employeeStatusVersionSchema.parse({...row,suspensionEndDate:formatLocalDate(row.suspensionEndDate??null),effectiveFrom:row.effectiveFrom?.toISOString(),recordedAt:row.recordedAt?.toISOString()});
  }

  async changeStatus(actorId: string, employeeId: string, input: ChangeEmployeeStatusRequest) {
    const current = await this.getCurrentStatusRow(this.pool, employeeId, true);
    const versionId = randomUUID();
    const effectiveFrom = new Date().toISOString();
    const content = { employeeId, previousStatus: current.status, status: input.status, reason: input.reason ?? null, suspensionEndDate: input.suspensionEndDate ?? null };
    const version = prepareHistoricalVersion('EMPLOYEE_STATUS', versionId, effectiveFrom, content);
    const timezone = input.status === 'SUSPENDED' && input.suspensionEndDate ? await getInstallationTimezone(this.pool) : null;
    await this.integrity.append({ eventType: `EMPLOYEE_${input.status}`, employeeId, effectiveAt: new Date(effectiveFrom), actor: { type: 'USER', userId: actorId }, source: 'ADMIN', references: [{ type: 'EMPLOYEE_STATUS_VERSION', id: versionId, hash: version.contentHash }], data: { previousStatus: current.status } }, async (client, event) => {
      const locked = await this.getCurrentStatusRow(client, employeeId, true);
      if (locked.id !== current.id) throw new ApiError(409, 'EMPLOYEE_STATUS_CONFLICT', 'El estado laboral cambió durante la operación.');
      await client.query(`insert into employee_status_versions (id,employee_id,previous_status,status,reason,effective_from,suspension_end_date,recorded_at,actor_id,content,canonical_content,content_hash,event_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13)`, [versionId, employeeId, current.status, input.status, input.reason ?? null, effectiveFrom, input.suspensionEndDate ?? null, event.payload.recordedAt, actorId, JSON.stringify(content), version.canonicalContent, version.contentHash, event.payload.eventId]);
      if (timezone && input.suspensionEndDate) {
        const runAt = Temporal.PlainDate.from(input.suspensionEndDate).add({ days: 1 }).toZonedDateTime({ timeZone: timezone, plainTime: Temporal.PlainTime.from('00:00') });
        await client.query(`insert into jobs(kind,logical_key,payload,run_at) values ('EMPLOYEE_REACTIVATION',$1,$2::jsonb,$3) on conflict(logical_key) do nothing`, [`employee-reactivation:${versionId}`, JSON.stringify({ employeeId, suspensionVersionId: versionId }), new Date(runAt.epochMilliseconds)]);
      }
      await recordActivity(client, { actorId, action: 'EMPLOYEE_STATUS_CHANGED', targetRef: employeeId, metadata: { from: current.status, to: input.status } });
    });
    return (await this.getStatusHistory(employeeId)).items[0];
  }

  private async getCurrentStatusRow(database: Pool | PoolClient, employeeId: string, lock = false): Promise<{ id: string; status: EmployeeStatus }> {
    const employee = await database.query('select id from employees where id=$1' + (lock ? ' for update' : ''), [employeeId]);
    if (!employee.rows[0]) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'El trabajador no existe.');
    const result = await database.query<{ id: string; status: EmployeeStatus }>(`select id,status::text status from employee_status_versions where employee_id=$1 and effective_from<=now() order by effective_from desc,recorded_at desc,id desc limit 1`, [employeeId]);
    const row = result.rows[0];
    if (!row) throw new Error('Employee status missing');
    return row;
  }

  async bindPhone(actorId: string, employeeId: string, rawPhone: string) {
    return this.changePhone(actorId, employeeId, normalizeEmployeePhone(rawPhone), 'BIND');
  }

  async unbindPhone(actorId: string, employeeId: string) {
    const binding = await this.pool.query<{ phone_e164: string }>('select phone_e164 from active_phone_bindings where employee_id=$1', [employeeId]);
    const phone = binding.rows[0]?.phone_e164;
    if (!phone) throw new ApiError(404, 'PHONE_BINDING_NOT_FOUND', 'El trabajador no tiene un teléfono vigente.');
    return this.changePhone(actorId, employeeId, phone, 'UNBIND');
  }

  private async changePhone(actorId: string, employeeId: string, phone: string, action: 'BIND' | 'UNBIND') {
    const versionId = randomUUID(); const effectiveFrom = new Date().toISOString();
    const content = { employeeId, phoneE164: phone, action };
    const version = prepareHistoricalVersion('EMPLOYEE_PHONE', versionId, effectiveFrom, content);
    try {
      await this.integrity.append({ eventType: action === 'BIND' ? 'EMPLOYEE_PHONE_BOUND' : 'EMPLOYEE_PHONE_UNBOUND', employeeId, effectiveAt: new Date(effectiveFrom), actor: { type: 'USER', userId: actorId }, source: 'ADMIN', references: [{ type: 'EMPLOYEE_PHONE_VERSION', id: versionId, hash: version.contentHash }], data: {} }, async (client, event) => {
        if (!(await findEmployee(client, employeeId, true))) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'El trabajador no existe.');
        await client.query(`insert into employee_phone_versions(id,employee_id,phone_e164,action,effective_from,recorded_at,actor_id,content,canonical_content,content_hash,event_id) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11)`, [versionId, employeeId, phone, action, effectiveFrom, event.payload.recordedAt, actorId, JSON.stringify(content), version.canonicalContent, version.contentHash, event.payload.eventId]);
        if (action === 'BIND') await client.query(`insert into active_phone_bindings(employee_id,phone_e164,version_id) values($1,$2,$3) on conflict(employee_id) do update set phone_e164=excluded.phone_e164,version_id=excluded.version_id`, [employeeId, phone, versionId]);
        else await client.query('delete from active_phone_bindings where employee_id=$1 and phone_e164=$2', [employeeId, phone]);
        await recordActivity(client, { actorId, action: 'EMPLOYEE_PHONE_CHANGED', targetRef: employeeId, metadata: { action } });
      });
    } catch (error) {
      if (isPgError(error, '23505')) throw new ApiError(409, 'PHONE_ALREADY_ASSIGNED', 'El número ya está asignado a otro trabajador.');
      throw error;
    }
    return (await this.getPhoneHistory(employeeId)).items[0];
  }

  async getPhoneHistory(employeeId: string) {
    await this.assertExists(employeeId);
    const result = await this.pool.query(`select id,employee_id "employeeId",phone_e164 "phoneE164",action,effective_from "effectiveFrom",recorded_at "recordedAt",actor_id "actorId",content_hash "contentHash" from employee_phone_versions where employee_id=$1 order by effective_from desc,recorded_at desc`, [employeeId]);
    return employeePhoneHistoryResponseSchema.parse({ items: result.rows.map((row: Record<string, unknown>) => ({ ...row, effectiveFrom: (row.effectiveFrom as Date).toISOString(), recordedAt: (row.recordedAt as Date).toISOString() })) });
  }

  async getConfigurationSnapshot(employeeId: string, at: Date) {
    await this.assertExists(employeeId);
    const status = await this.pool.query<SnapshotRow>(`select id,employee_id "employeeId",previous_status "previousStatus",status,reason,effective_from "effectiveFrom",suspension_end_date "suspensionEndDate",recorded_at "recordedAt",actor_id "actorId",content_hash "contentHash" from employee_status_versions where employee_id=$1 and effective_from <= $2 order by effective_from desc,recorded_at desc limit 1`, [employeeId, at]);
    const phone = await this.pool.query<SnapshotRow>(`select id,employee_id "employeeId",phone_e164 "phoneE164",action,effective_from "effectiveFrom",recorded_at "recordedAt",actor_id "actorId",content_hash "contentHash" from employee_phone_versions where employee_id=$1 and effective_from <= $2 order by effective_from desc,recorded_at desc limit 1`, [employeeId, at]);
    const schedule = await this.pool.query<SnapshotRow>(`select id,schedule_id "scheduleId",content_hash "contentHash",action from employee_schedule_assignments where employee_id=$1 and effective_from_date <= $2::date order by effective_from_date desc,recorded_at desc limit 1`, [employeeId, at]);
    const zones = await this.getAuthorizedZones(employeeId, at);
    const normalize = (row: SnapshotRow | undefined) => row ? { ...row, suspensionEndDate:formatLocalDate(row.suspensionEndDate??null),effectiveFrom: row.effectiveFrom?.toISOString(), recordedAt: row.recordedAt?.toISOString() } : null;
    return employeeConfigurationSnapshotSchema.parse({ employeeId, at: at.toISOString(), status: normalize(status.rows[0]), phone: phone.rows[0]?.action === 'BIND' ? normalize(phone.rows[0]) : null, scheduleAssignment: schedule.rows[0]?.action === 'ASSIGN' ? schedule.rows[0] : null, zoneAssignments: zones.map((zone) => ({ id: zone.assignmentId, zoneId: zone.zoneId, contentHash: zone.assignmentHash })) });
  }

  async getAuthorizedZones(employeeId: string, at: Date): Promise<Array<{ assignmentId: string; assignmentHash: string; zoneId: string; versionId: string; name: string; latitude: string; longitude: string; radiusMeters: string }>> {
    const result = await this.pool.query<AuthorizedZoneRow>(`with latest as (
      select distinct on(zone_id) id,zone_id,action,content_hash from employee_zone_assignment_events
      where employee_id=$1 and effective_from <= $2 order by zone_id,effective_from desc,recorded_at desc,id desc)
      select l.id assignment_id,l.content_hash assignment_hash,l.zone_id,zv.id version_id,zv.name,zv.latitude::text,zv.longitude::text,zv.radius_meters::text
      from latest l join lateral(select * from zone_versions where zone_id=l.zone_id and effective_from <= $2 and enabled order by effective_from desc,version desc limit 1) zv on true where l.action='GRANT' order by zv.name`, [employeeId, at]);
    return result.rows.map((row) => ({ assignmentId: row.assignment_id, assignmentHash: row.assignment_hash, zoneId: row.zone_id, versionId: row.version_id, name: row.name, latitude: row.latitude, longitude: row.longitude, radiusMeters: row.radius_meters }));
  }

  async findByPhone(phone: string) {
    let normalized:string;try{normalized=normalizeEmployeePhone(phone)}catch{return null}
    const result = await this.pool.query<{ employee_id: string }>('select employee_id from active_phone_bindings where phone_e164=$1', [normalized]);
    const id = result.rows[0]?.employee_id;
    return id ? this.get(id) : null;
  }

  private async assertExists(employeeId: string) { if (!(await findEmployee(this.pool, employeeId))) throw new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'El trabajador no existe.'); }
}
