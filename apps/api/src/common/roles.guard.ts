import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '@wms/shared';
import { verifyAuthToken } from '../auth/token';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
    }>();

    const authHeader = request.headers.authorization;
    const token = authHeader?.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const payload = token ? verifyAuthToken(token) : null;
    if (!payload) {
      throw new UnauthorizedException('Sesión expirada o no iniciada');
    }

    const effectiveRole =
      payload.role === UserRole.ADMIN && request.headers['x-user-role']
        ? (request.headers['x-user-role'] as UserRole)
        : payload.role;

    return required.includes(effectiveRole);
  }
}
