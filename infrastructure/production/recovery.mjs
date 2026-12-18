// Node 24. Small installations only. No plaintext dump on disk.
import { spawnSync } from 'node:child_process';
import process from 'node:process';
import console from 'node:console';
import { Buffer } from 'node:buffer';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync as read, writeFileSync, readdirSync, statSync, unlinkSync, mkdirSync, realpathSync } from 'node:fs';
import { join, basename } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

const [, , operation, ...args] = process.argv;
const digest = data => createHash('sha256').update(data).digest('hex');
const write = (file, data) => writeFileSync(file, data, { mode: 0o600, flag: 'wx' });
const log = fields => console.log(JSON.stringify({ time: new Date(), operation, ...fields }));
let stage = 'configuration';
function docker(argv, input) {
  const result = spawnSync('docker', argv, { input, maxBuffer: 512 * 1024 ** 2 });
  if (result.status !== 0) throw new Error();
  return result.stdout;
}
function key(file) {
  const hex = read(file, 'utf8').trim();
  if (!/^[a-f0-9]{64}$/.test(hex)) throw new Error();
  return Buffer.from(hex, 'hex');
}
function archive(kind, data, keyFile, destination, days) {
  const dir = realpathSync(destination);
  if (!statSync(dir).isDirectory() || realpathSync(keyFile).startsWith(dir)) throw new Error();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(keyFile), iv);
  cipher.setAAD(Buffer.from(kind));
  const encrypted = Buffer.concat([iv, cipher.update(data), cipher.final(), cipher.getAuthTag()]);
  const name = 'checador-' + kind + '-' + Date.now() + '-' + randomUUID() + '.gcm';
  const file = join(dir, name);
  const sha256 = digest(encrypted);
  stage = 'transfer-' + kind;
  write(file, encrypted);
  if (digest(read(file)) !== sha256) throw new Error();
  write(file + '.sha256', sha256 + '  ' + name + '\n');
  log({ name, sha256 });
  if (days === 0) return;
  stage = 'retention';
  for (const item of readdirSync(dir)) {
    if (!/^checador-(db|identity)-\d{13}-[a-f0-9-]{36}\.gcm$/.test(item) ||
        !item.startsWith('checador-' + kind + '-')) continue;
    const old = join(dir, item);
    if (statSync(old).mtimeMs < Date.now() - days * 86400000 &&
        digest(read(old)) === read(old + '.sha256','utf8').split(' ')[0]) {
      unlinkSync(old);
      unlinkSync(old + '.sha256');
      log({ expired: item });
    }
  }
}
function decrypt(kind, file, keyFile) {
  stage = 'authenticate-' + kind;
  const data = read(file);
  if (!basename(file).startsWith('checador-' + kind + '-') ||
      digest(data) !== read(file + '.sha256','utf8').split(' ')[0]) throw new Error();
  const decipher = createDecipheriv('aes-256-gcm', key(keyFile), data.subarray(0,12));
  decipher.setAAD(Buffer.from(kind));
  decipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([decipher.update(data.subarray(12,-16)), decipher.final()]);
}
async function restore(data) {
  const container = 'checador-restore-' + randomUUID();
  stage = 'isolated-cluster';
  docker(['run','-d','--network','none','--name',container,'-e','POSTGRES_HOST_AUTH_METHOD=trust',
    '-e','POSTGRES_DB=checador','postgres:18-alpine','postgres','-c','log_min_error_statement=panic','-c','log_error_verbosity=terse']);
  log({ container });
  const exec = (...command) => ['exec','-i',container,...command,'-U','postgres','-d','checador'];
  for (let attempt = 0; attempt < 60; attempt++) {
    await wait(1000);
    if (spawnSync('docker',exec('pg_isready','-h','127.0.0.1')).status === 0) break;
  }
  stage = 'roles';
  docker(exec('psql','-v','ON_ERROR_STOP=1'),`
    CREATE ROLE checador_runtime NOLOGIN;
    CREATE ROLE checador_owner NOLOGIN;
    CREATE ROLE checador_migrator NOLOGIN;
    CREATE ROLE checador_http NOLOGIN NOINHERIT;
    GRANT checador_runtime TO checador_http;
    GRANT checador_owner TO checador_migrator, postgres;
    GRANT checador_runtime, checador_migrator TO postgres;`);
  stage = 'pg_restore';
  docker(exec('pg_restore','--exit-on-error','--single-transaction'), data);
}
try {
  process.umask(0o077);
  if (operation === 'backup') {
    const [container, dir, keyFile, retention = '0'] = args;
    if (!/^[a-zA-Z0-9][\w.-]+$/.test(container)) throw new Error();
    stage = 'pg_dump';
    const data = docker(['exec',container,'pg_dump','-Fc','-U','postgres','-d','checador']);
    if (!/^\d+$/.test(retention)) throw new Error();
    archive('db', data, keyFile, dir, Number(retention));
  } else if (operation === 'identity') {
    const [envFile, pemFile, dir, keyFile, vapidFile] = args;
    const data = { env: read(envFile,'base64'), pem: read(pemFile,'base64') };
    if (vapidFile) data.vapid = read(vapidFile,'base64');
    archive('identity', Buffer.from(JSON.stringify(data)), keyFile, dir, 0);
  } else if (operation === 'restore') {
    await restore(decrypt('db', args[0], args[1]));
  } else if (operation === 'recover-identity') {
    const data = JSON.parse(decrypt('identity', args[0], args[1]).toString());
    mkdirSync(args[2], { mode: 0o700 });
    write(join(args[2],'production.env'), Buffer.from(data.env,'base64'));
    write(join(args[2],'signing.pem'), Buffer.from(data.pem,'base64'));
    if (data.vapid) write(join(args[2],'vapid.key'), Buffer.from(data.vapid,'base64'));
  } else throw new Error();
  log({ result: 'ok' });
} catch {
  log({ result: 'failed', stage });
  process.exitCode = 1;
}
