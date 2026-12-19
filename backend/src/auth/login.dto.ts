import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'guest1' })
  @IsString()
  @Matches(/\S/, { message: 'Korisničko ime ne sme biti prazno.' })
  login!: string;

  @ApiProperty({ example: 'demo-guest1' })
  @IsString()
  @IsNotEmpty({ message: 'Lozinka ne sme biti prazna.' })
  password!: string;
}
