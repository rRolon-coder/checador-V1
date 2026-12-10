import { z } from 'zod';

import { parseNamedArguments } from './arguments.js';
import { generateSigningKeyFiles } from '../modules/integrity/crypto.js';

const values = parseNamedArguments(process.argv.slice(2));
const input = z
  .object({
    privateKeyPath: z.string().min(1),
    publicKeyPath: z.string().min(1),
  })
  .parse({
    privateKeyPath: values.get('--private-key-path'),
    publicKeyPath: values.get('--public-key-path'),
  });

const generated = await generateSigningKeyFiles(
  input.privateKeyPath,
  input.publicKeyPath,
);
console.info(`Par Ed25519 generado. Identificador público: ${generated.keyId}`);
