import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '../common/contracts';
import { AuthService } from './auth.service';
import type { DemoUser } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import type { AuthenticatedRequest } from './jwt-auth.guard';
import { LoginDto } from './login.dto';
import { Roles } from './roles.decorator';
import { RolesGuard } from './roles.guard';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ThrottlerGuard)
  login(
    @Body() body: LoginDto,
  ): Promise<{ accessToken: string; expiresAt: string; user: DemoUser }> {
    return this.authService.login(body.login.trim(), body.password);
  }

  @ApiBearerAuth()
  @Get('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles([Role.GUEST, Role.HOST, Role.ADMIN])
  me(@Req() request: AuthenticatedRequest): DemoUser {
    return request.user;
  }
}
