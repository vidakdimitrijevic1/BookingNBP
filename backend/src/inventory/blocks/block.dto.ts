import { IsString, Matches, IsInt, Min, Max } from 'class-validator';

export class BlockDatesDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to!: string;
}

export class CreateBlockDto extends BlockDatesDto {
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  offerVersion!: number;
}
