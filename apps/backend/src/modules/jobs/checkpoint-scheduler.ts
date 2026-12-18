import { Temporal } from '@js-temporal/polyfill';
import type { Logger } from 'pino';
import type { Pool, QueryResultRow } from 'pg';
import { z } from 'zod';

import type { CheckpointService } from '../integrity/checkpoint-service.js';
import { localDateSchema } from '../integrity/protocol.js';

const jobPayloadSchema = z.object({ localDate: localDateSchema }).strict();

interface ClaimedJob extends QueryResultRow {
  id: string;
  attempts: number;
  payload: unknown;
}

export class CheckpointScheduler {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  get isRunning() { return this.running; }


  constructor(
    private readonly pool: Pool,
    private readonly checkpoints: CheckpointService,
    private readonly logger: Logger,
    private readonly pollIntervalMs: number,
    private readonly now: () => Temporal.Instant = () => Temporal.Now.instant(),
  ) {}

  private async getTimezone(): Promise<string | null> {
    const installation = await this.pool.query<{ timezone: string }>(
      'select timezone from installation limit 1',
    );
    return installation.rows[0]?.timezone ?? null;
  }

  private async scheduleDate(
    localDate: Temporal.PlainDate,
    timezone: string,
  ): Promise<void> {
    const nextMidnight = localDate.add({ days: 1 }).toZonedDateTime({
      timeZone: timezone,
      plainTime: Temporal.PlainTime.from('00:00:00'),
    });
    await this.pool.query(
      `insert into jobs (kind, logical_key, payload, run_at)
       values ('DAILY_CHECKPOINT', $1, $2::jsonb, $3)
       on conflict (logical_key) do nothing`,
      [
        `daily-checkpoint:${localDate.toString()}`,
        JSON.stringify({ localDate: localDate.toString() }),
        new Date(nextMidnight.epochMilliseconds),
      ],
    );
  }

  async ensureCurrentJob(): Promise<void> {
    const timezone = await this.getTimezone();
    if (timezone === null) return;
    const localDate = this.now().toZonedDateTimeISO(timezone).toPlainDate();
    await this.scheduleDate(localDate, timezone);
  }

  private async scheduleMissedSuccessor(localDate: string): Promise<void> {
    const timezone = await this.getTimezone();
    if (timezone === null) return;
    const successor = Temporal.PlainDate.from(localDate).add({ days: 1 });
    const current = this.now().toZonedDateTimeISO(timezone).toPlainDate();
    if (Temporal.PlainDate.compare(successor, current) <= 0) {
      await this.scheduleDate(successor, timezone);
    }
  }

  private async claimDueJob(): Promise<ClaimedJob | null> {
    const result = await this.pool.query<ClaimedJob>(
      `with candidate as (
         select id
         from jobs
         where kind = 'DAILY_CHECKPOINT'
           and run_at <= now()
           and (
             state = 'PENDING'
             or (state = 'RUNNING' and lease_until < now())
           )
         order by run_at, id
         for update skip locked
         limit 1
       )
       update jobs job
       set state = 'RUNNING',
           attempts = attempts + 1,
           lease_until = now() + interval '5 minutes',
           updated_at = now(),
           last_error = null
       from candidate
       where job.id = candidate.id
       returning job.id, job.attempts, job.payload`,
    );
    return result.rows[0] ?? null;
  }

  async runOnce(): Promise<boolean> {
    await this.ensureCurrentJob();
    const job = await this.claimDueJob();
    if (job === null) return false;
    try {
      const payload = jobPayloadSchema.parse(job.payload);
      await this.checkpoints.create(payload.localDate);
      await this.scheduleMissedSuccessor(payload.localDate);
      await this.pool.query(
        `update jobs
         set state = 'COMPLETED', completed_at = now(), lease_until = null,
             updated_at = now(), last_error = null
         where id=$1 and attempts=$2 and state='RUNNING'`,[job.id,job.attempts],
      );
      return true;
    } catch (error: unknown) {
      await this.pool.query(
        `update jobs
         set state = 'PENDING', run_at = now() + interval '1 minute',
             lease_until = null, updated_at = now(),
             last_error = 'CHECKPOINT_FAILED'
         where id=$1 and attempts=$2 and state='RUNNING'`,[job.id,job.attempts],
      );
      this.logger.error(
        { err: error instanceof Error ? { name: error.name } : { name: 'UnknownError' } },
        'Falló la generación programada del checkpoint',
      );
      return false;
    }
  }

  start(): void {
    if (this.timer !== undefined) return;
    const tick = async () => {
      if (this.running) return;
      this.running = true;
      try {
        await this.runOnce();
      } catch (error: unknown) {
        this.logger.error(
          { err: error instanceof Error ? { name: error.name } : { name: 'UnknownError' } },
          'Falló el ciclo del programador de checkpoints',
        );
      } finally {
        this.running = false;
      }
    };
    void tick();
    this.timer = setInterval(() => void tick(), this.pollIntervalMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}
