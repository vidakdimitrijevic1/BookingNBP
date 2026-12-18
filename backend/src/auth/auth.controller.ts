import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import type { DemoUser } from './auth.service';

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
  me(@Headers('authorization') authorization?: string): Promise<DemoUser> {
    return this.authService.getCurrentUser(authorization);
  }
}
