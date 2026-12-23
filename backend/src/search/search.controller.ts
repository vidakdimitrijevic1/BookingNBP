import { Controller, Get, Query, ValidationPipe } from '@nestjs/common';

import { ApiTags } from '@nestjs/swagger';
import { SearchService } from './search.service';
import { SearchQueryDto } from './search.dto';
import { createValidationException } from '../common/api-errors';

@ApiTags('Search')
@Controller('accommodations')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('search')
  search(
    @Query(
      new ValidationPipe({
        transform: true,
        exceptionFactory: createValidationException,
      }),
    )
    query: SearchQueryDto,
  ) {
    return this.searchService.search(query);
  }
}
