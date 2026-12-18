import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export function vaultReady() {
  return /^[a-f0-9]{64}$/i.test(process.env.CONNECTOR_ENCRYPTION_KEY || '');
}
function key() {
  if (!vaultReady()) throw new Error('Configure CONNECTOR_ENCRYPTION_KEY with 32 random bytes in hex');
  return Buffer.from(process.env.CONNECTOR_ENCRYPTION_KEY, 'hex');
}
export function seal(data, scope) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  cipher.setAAD(Buffer.from(scope));
  const bytes = Buffer.concat([cipher.update(JSON.stringify(data)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString('base64');
}
export function unseal(value, scope) {
  const bytes = Buffer.from(value, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(scope));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString());
}
export const digest = (text) => createHash('sha256').update(text).digest('hex');
export const nonce = () => randomBytes(32).toString('base64url');

export function scrub(value, secrets = {}) {
  const text =
    typeof value === 'string'
      ? value
      : JSON.stringify(value ?? null, (k, v) =>
          /^(authorization|password|secret|cookie|set-cookie|access_token|refresh_token|api[-_]?key|token)$/i.test(
            k,
          )
            ? '[redacted]'
            : v,
        );
  const literals = new Set();
  function collect(v) {
    if (v && typeof v === 'object') Object.values(v).forEach(collect);
    if (typeof v === 'string' && v) {
      literals.add(v);
      literals.add(encodeURIComponent(v));
      literals.add(JSON.stringify(v).slice(1, -1));
      if (/^Bearer /i.test(v)) literals.add(v.slice(7));
    }
  }
  collect(secrets);
  let output = text.replace(/\bBearer\s+[^\s",]+/gi, 'Bearer [redacted]');
  for (const s of literals) output = output.replaceAll(s, '[redacted]');
  const bytes = Buffer.from(output);
  return bytes.length <= 16384 ? output : bytes.subarray(0, 16340).toString() + '\n[Result truncated]';
}
