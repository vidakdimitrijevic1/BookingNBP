import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsUUID,
  IsString,
  IsNotEmpty,
  IsInt,
  Min,
  Max,
  IsArray,
  IsOptional,
  ValidateNested,
  ArrayMaxSize,
} from 'class-validator';

export class NearAttractionDto {
  @ApiProperty()
  @IsUUID()
  attractionId: string;

  @ApiProperty({ example: 350 })
  @IsInt()
  @Min(0)
  @Max(50000)
  distanceMeters: number;
}

export class AccommodationDto {
  @ApiProperty({ example: 'Apartman Centar' })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  address: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty()
  @IsUUID()
  cityId: string;

  @ApiProperty({ example: 5000 })
  @IsInt()
  @Min(1)
  priceCents: number;

  @ApiProperty({ example: 4 })
  @IsInt()
  @Min(1)
  @Max(20)
  capacity: number;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  imageKey?: string | null;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  amenityIds: string[];

  @ApiProperty({ type: [NearAttractionDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => NearAttractionDto)
  near: NearAttractionDto[];
}

export class CreateAccommodationDto extends AccommodationDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id: string;
}
