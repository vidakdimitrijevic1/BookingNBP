import {
  Controller,
  Get,
  Query,
  ValidationPipe,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';

import { ApiTags } from '@nestjs/swagger';
import { SearchService } from './search.service';
import { SearchQueryDto, SimilarQueryDto } from './search.dto';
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

  @Get(':id/similar')
  getSimilarAccommodations(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
        exceptionFactory: createValidationException,
      }),
    )
    query: SimilarQueryDto,
  ) {
    return this.searchService.getSimilarAccommodations(id, query);
  }

  @Get(':id')
  getAccommodationDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.searchService.getAccommodationDetail(id);
  }
}
