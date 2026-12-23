import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, Matches } from 'class-validator';

export class CityDto {
  @ApiProperty({ example: 'Niš' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'RS' })
  @IsString()
  @Matches(/^[A-Za-z]{2}$/)
  countryCode: string;

  @ApiProperty({ example: 'Europe/Belgrade' })
  @IsString()
  @IsNotEmpty()
  zone: string;
}

export class AmenityDto {
  @ApiProperty({ example: 'Wi-Fi' })
  @IsString()
  @IsNotEmpty()
  name: string;
}
