import { createHash, timingSafeEqual } from 'node:crypto';
import {
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '@wms/shared';
import { signAuthToken, verifyAuthToken } from './token';

function safeEquals(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

const MAX_LOGIN_ATTEMPTS = 10;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

@Injectable()
export class AuthService implements OnModuleInit {
  private readonly failedAttempts = new Map<
    string,
    { count: number; resetAt: number }
  >();

  onModuleInit() {
    if (process.env.NODE_ENV === 'production') {
      if (!process.env.AUTH_SECRET || !process.env.AUTH_PASSWORD) {
        throw new Error(
          'AUTH_SECRET and AUTH_PASSWORD must be configured in production',
        );
      }
    }
  }

  private getCredentials() {
    return {
      username: process.env.AUTH_USER || 'admin',
      password: process.env.AUTH_PASSWORD || 'admin1234',
    };
  }

  login(username: string, password: string, clientKey = 'default') {
    const now = Date.now();
    const record = this.failedAttempts.get(clientKey);
    if (record && record.resetAt > now && record.count >= MAX_LOGIN_ATTEMPTS) {
      throw new HttpException(
        'Demasiados intentos fallidos. Intentá de nuevo en unos minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const creds = this.getCredentials();
    const u = (username ?? '').trim();
    const p = password ?? '';
    if (!u || !p || !safeEquals(u, creds.username) || !safeEquals(p, creds.password)) {
      const nextCount = record && record.resetAt > now ? record.count + 1 : 1;
      this.failedAttempts.set(clientKey, {
        count: nextCount,
        resetAt: record && record.resetAt > now ? record.resetAt : now + LOGIN_WINDOW_MS,
      });
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }

    this.failedAttempts.delete(clientKey);
    const token = signAuthToken(creds.username, UserRole.ADMIN);
    return {
      token,
      user: {
        username: creds.username,
        role: UserRole.ADMIN,
      },
    };
  }

  getSession(authHeader?: string) {
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const payload = token ? verifyAuthToken(token) : null;
    if (!payload) {
      return { authenticated: false as const };
    }
    return {
      authenticated: true as const,
      user: {
        username: payload.sub,
        role: payload.role,
      },
    };
  }
}
