import { Injectable } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import type { DemoUser } from './auth.service';

export type AuthenticatedRequest = Request & { user: DemoUser };

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: DemoUser }>();

    request.user = await this.authService.getCurrentUser(
      request.headers.authorization,
    );

    return true;
  }
}