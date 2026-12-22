import {
  IsUUID,
  IsString,
  Matches,
  IsInt,
  Min,
  Max,
  IsOptional,
  IsIn,
} from 'class-validator';

import type { BookingPhase } from './booking.types';

export class CreateHoldDto {
  @IsUUID()
  a!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to!: string;

  @IsInt()
  @Min(1)
  @Max(20)
  guests!: number;

  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  offerVersion!: number;
}

export class BookingListDto {
  @IsOptional()
  @IsIn(['upcoming', 'current', 'past', 'cancelled'])
  status?: BookingPhase;

  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  page?: string;

  @IsOptional()
  @Matches(/^[1-9]\d*$/)
  size?: string;
}
