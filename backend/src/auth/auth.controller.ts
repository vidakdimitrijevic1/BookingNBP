import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import type { DemoUser } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { AuthenticatedRequest } from './jwt-auth.guard';
import { Role } from '../common/contracts';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  login(
    @Body() body: { login?: unknown; password?: unknown } | undefined,
  ): Promise<{ accessToken: string; expiresAt: string; user: DemoUser }> {
    const login = body?.login;
    const password = body?.password;

    if (
      typeof login !== 'string' ||
      login.trim() === '' ||
      typeof password !== 'string' ||
      password === ''
    ) {
      throw new BadRequestException('Unesi login i lozinku.');
    }

    return this.authService.login(login.trim(), password);
  }
  @Get('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles([Role.GUEST, Role.HOST, Role.ADMIN])
  me(@Req() request: AuthenticatedRequest): DemoUser {
    return request.user;
  }
}
