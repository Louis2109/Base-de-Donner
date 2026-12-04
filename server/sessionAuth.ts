import crypto from 'node:crypto';
import type { EmployeeRole } from '../src/types/kpms.ts';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32);

function getSessionSecret(): Buffer {
  const configured = process.env.KPMS_SESSION_SECRET?.trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_SESSION_SECRET;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string | undefined): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyAdminEnvPasscode(candidate: string): boolean {
  const configured = process.env.KPMS_ADMIN_PASSCODE?.trim();
  if (!configured || !candidate) return false;
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(a, b);
}

export interface KpmsSessionPayload {
  email: string;
  name: string;
  role: EmployeeRole;
  exp: number;
}

export function signKpmsSessionToken(
  payload: Omit<KpmsSessionPayload, 'exp'>,
  ttlSeconds = 60 * 60 * 24
): string {
  const fullPayload: KpmsSessionPayload = {
    ...payload,
    email: payload.email.toLowerCase().trim(),
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const body = base64UrlEncode(JSON.stringify(fullPayload));
  const sig = base64UrlEncode(crypto.createHmac('sha256', getSessionSecret()).update(body).digest());
  return `kpms.${body}.${sig}`;
}

export function verifyKpmsSessionToken(token: string): KpmsSessionPayload | null {
  if (!token.startsWith('kpms.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, body, sig] = parts;
  if (!body || !sig) return null;

  try {
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', getSessionSecret()).update(body).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const parsed = JSON.parse(base64UrlDecode(body).toString('utf-8')) as KpmsSessionPayload;
    if (!parsed.email || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}
