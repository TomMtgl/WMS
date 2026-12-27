import { createHmac, timingSafeEqual } from 'node:crypto';
import { UserRole } from '@wms/shared';

export interface AuthTokenPayload {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
}

const DEFAULT_SECRET = 'wms-local-dev-secret-change-me';
const TOKEN_TTL_SEC = 7 * 24 * 60 * 60;
const JWT_HEADER = Buffer.from(
  JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
).toString('base64url');

function getSecret(): string {
  return process.env.AUTH_SECRET || DEFAULT_SECRET;
}

export function signAuthToken(username: string, role: UserRole): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: AuthTokenPayload = {
    sub: username,
    role,
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SEC,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString(
    'base64url',
  );
  const signingInput = `${JWT_HEADER}.${encodedPayload}`;
  const sig = createHmac('sha256', getSecret())
    .update(signingInput)
    .digest('base64url');
  return `${signingInput}.${sig}`;
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, encodedPayload, sig] = parts;
  if (!header || !encodedPayload || !sig) return null;

  try {
    const parsedHeader = JSON.parse(
      Buffer.from(header, 'base64url').toString('utf8'),
    ) as { alg?: string; typ?: string };
    if (parsedHeader.alg !== 'HS256') return null;
  } catch {
    return null;
  }

  const signingInput = `${header}.${encodedPayload}`;
  const expected = createHmac('sha256', getSecret())
    .update(signingInput)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8'),
    ) as AuthTokenPayload;
    if (!parsed.sub || !parsed.role || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

