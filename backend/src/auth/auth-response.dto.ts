import { ApiProperty } from '@nestjs/swagger';
import { Role } from '../common/contracts';
import type { DemoUser } from './auth.service';

export class AuthUserDto implements DemoUser {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'Demo gost' })
  displayName!: string;

  @ApiProperty({ enum: Role, example: Role.GUEST })
  role!: Role;
}

export class LoginResponseDto {
  @ApiProperty({ description: 'JWT pristupni token.' })
  accessToken!: string;

  @ApiProperty({ format: 'date-time' })
  expiresAt!: string;

  @ApiProperty({ type: AuthUserDto })
  user!: AuthUserDto;
}
