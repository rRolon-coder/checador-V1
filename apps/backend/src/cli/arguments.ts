export function parseNamedArguments(arguments_: string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (let index = 0; index < arguments_.length; index += 2) {
    const key = arguments_[index];
    const value = arguments_[index + 1];
    if (key === undefined || value === undefined || !key.startsWith('--')) {
      throw new Error('Los argumentos deben utilizar el formato --nombre <valor>.');
    }
    if (values.has(key)) throw new Error(`El argumento ${key} está repetido.`);
    values.set(key, value);
  }
  return values;
}
