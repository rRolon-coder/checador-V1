import 'dotenv/config';

import { passwordSchema, usernameSchema } from '@checador/contracts';
import { z } from 'zod';

import { getRuntimeDatabaseUrl, parseEnvironment } from '../config/env.js';
import { createDatabase } from '../db/client.js';
import { ApiError } from '../shared/errors.js';
import { UserService } from '../modules/users/user-service.js';

const argumentsSchema = z.object({
  username: usernameSchema,
  displayName: z.string().trim().min(1).max(120),
});

function parseArguments(arguments_: string[]) {
  const values = new Map<string, string>();
  for (let index = 0; index < arguments_.length; index += 2) {
    const key = arguments_[index];
    const value = arguments_[index + 1];
    if (key === undefined || value === undefined || !key.startsWith('--')) {
      throw new Error(
        'Uso: --username <usuario> --display-name <nombre visible>',
      );
    }
    values.set(key, value);
  }
  return argumentsSchema.parse({
    username: values.get('--username'),
    displayName: values.get('--display-name'),
  });
}

async function readPassword(): Promise<string> {
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return Buffer.concat(chunks).toString('utf8').replace(/[\r\n]+$/, '');
  }

  return new Promise((resolve, reject) => {
    const input = process.stdin;
    const output = process.stdout;
    let password = '';
    output.write('Contraseña temporal: ');
    input.setRawMode(true);
    input.resume();
    input.setEncoding('utf8');

    const cleanup = () => {
      input.setRawMode(false);
      input.pause();
      input.removeListener('data', onData);
      output.write('\n');
    };

    const onData = (data: string | Buffer) => {
      const value = String(data);
      if (value === '\u0003') {
        cleanup();
        reject(new Error('Operación cancelada.'));
      } else if (value === '\r' || value === '\n') {
        cleanup();
        resolve(password);
      } else if (value === '\u0008' || value === '\u007f') {
        password = password.slice(0, -1);
      } else {
        password += value;
      }
    };

    input.on('data', onData);
  });
}

const environment = parseEnvironment(process.env);
const input = parseArguments(process.argv.slice(2));
const password = passwordSchema.parse(await readPassword());
const { pool } = createDatabase(
  getRuntimeDatabaseUrl(environment),
  environment.DATABASE_RUNTIME_ROLE,
);

try {
  const user = await new UserService(pool).bootstrapAdmin(
    input.username,
    input.displayName,
    password,
  );
  console.info(`Administrador inicial creado: ${user.username}`);
} catch (error: unknown) {
  if (error instanceof ApiError) {
    console.error(error.message);
    process.exitCode = 1;
  } else {
    throw error;
  }
} finally {
  await pool.end();
}
