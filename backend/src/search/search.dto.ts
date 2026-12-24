import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type, Transform } from 'class-transformer';
import {
  IsUUID,
  Matches,
  IsInt,
  IsOptional,
  Min,
  Max,
  IsIn,
  IsArray,
  ArrayMaxSize,
} from 'class-validator';

export class SearchQueryDto {
  @ApiProperty()
  @IsUUID()
  cityId: string;

  @ApiProperty({ example: '2027-02-10' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from: string;

  @ApiProperty({ example: '2027-02-13' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to: string;

  @ApiProperty({ example: 2 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  guests: number;

  @ApiPropertyOptional({ example: 3000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minCents?: number;

  @ApiPropertyOptional({ example: 8000 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxCents?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(({ value }) =>
    value === undefined
      ? undefined
      : [...new Set(Array.isArray(value) ? value : [value])],
  )
  @IsArray()
  @IsUUID('all', { each: true })
  @ArrayMaxSize(20)
  amenityIds?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  attractionId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ example: 500 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(50000)
  maxMeters?: number;

  @ApiPropertyOptional({ enum: ['priceAsc', 'priceDesc'] })
  @IsOptional()
  @IsIn(['priceAsc', 'priceDesc'])
  sort?: 'priceAsc' | 'priceDesc';

  @ApiPropertyOptional({ example: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  size?: number;
}

export class SimilarQueryDto {
  @ApiPropertyOptional({ example: '2027-02-10' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @ApiPropertyOptional({ example: '2027-02-13' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  guests?: number;
}
