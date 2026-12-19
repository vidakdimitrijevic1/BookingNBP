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
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { Role } from '../common/contracts';
import { AuthUserDto, LoginResponseDto } from './auth-response.dto';
import { AuthService } from './auth.service';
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
  @ApiOkResponse({
    description: 'Uspešna prijava.',
    type: LoginResponseDto,
  })
  @ApiBadRequestResponse({
    description: 'Neispravna ili nepoznata polja u zahtevu.',
    schema: {
      example: {
        message: ['property extra should not exist'],
        error: 'Bad Request',
        statusCode: 400,
      },
    },
  })
  @ApiUnauthorizedResponse({
    description: 'Pogrešan login ili lozinka.',
    schema: {
      example: {
        message: 'Pogrešan login ili lozinka.',
        error: 'Unauthorized',
        statusCode: 401,
      },
    },
  })
  @ApiTooManyRequestsResponse({
    description: 'Previše pokušaja prijave sa iste IP adrese.',
  })
  login(@Body() body: LoginDto): Promise<LoginResponseDto> {
    return this.authService.login(body.login.trim(), body.password);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles([Role.GUEST, Role.HOST, Role.ADMIN])
  @ApiBearerAuth()
  @ApiOkResponse({
    description: 'Podaci prijavljenog korisnika.',
    type: AuthUserDto,
  })
  @ApiUnauthorizedResponse({
    description: 'Token nedostaje, nevažeći je ili je istekao.',
    schema: {
      example: {
        message: 'Potreban je Bearer token.',
        error: 'Unauthorized',
        statusCode: 401,
      },
    },
  })
  @ApiForbiddenResponse({ description: 'Uloga nema pristup ruti.' })
  me(@Req() request: AuthenticatedRequest): AuthUserDto {
    return request.user;
  }
}
