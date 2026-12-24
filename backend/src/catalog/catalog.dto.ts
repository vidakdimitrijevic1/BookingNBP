import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, Matches, IsUUID } from 'class-validator';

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

export class CategoryDto {
  @ApiProperty({ example: 'Istorijske znamenitosti' })
  @IsString()
  @IsNotEmpty()
  name: string;
}

export class AttractionDto {
  @ApiProperty({ example: 'Niška tvrđava' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({ example: 'Istorijska tvrđava u centru Niša.' })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty()
  @IsUUID()
  cityId: string;

  @ApiProperty()
  @IsUUID()
  categoryId: string;
}
