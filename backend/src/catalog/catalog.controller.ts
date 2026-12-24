import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  NotFoundException,
  UseGuards,
  Put,
  Delete,
  Headers,
  HttpCode,
  Query,
  UnprocessableEntityException,
} from '@nestjs/common';

import { ApiTags, ApiBearerAuth, ApiHeader, ApiQuery } from '@nestjs/swagger';
import { CatalogService } from '../catalog/catalog.service';
import { SyncService } from './sync.service';
import { CityDto, AmenityDto, CategoryDto } from './catalog.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { requireVersion } from '../common/http-headers';
import { isUUID } from 'class-validator';
import { AttractionDto } from './catalog.dto';

@ApiTags('Catalog')
@Controller()
export class CatalogController {
  constructor(
    private readonly catalogService: CatalogService,
    private readonly syncService: SyncService,
  ) {}

  @Get('cities')
  async listCities() {
    return { items: await this.catalogService.listCities() };
  }

  @Get('cities/:id')
  async getCity(@Param('id', ParseUUIDPipe) id: string) {
    const city = await this.catalogService.getCity(id);

    if (!city) {
      throw new NotFoundException('Grad nije pronađen.');
    }

    return city;
  }

  @Post('cities')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  createCity(@Body() input: CityDto) {
    return this.syncService.createCity(input);
  }

  @Get('amenities')
  async listAmenities() {
    return { items: await this.catalogService.listAmenities() };
  }

  @Get('amenities/:id')
  async getAmenity(@Param('id', ParseUUIDPipe) id: string) {
    const amenity = await this.catalogService.getAmenity(id);

    if (!amenity) {
      throw new NotFoundException('Sadržaj nije pronađen.');
    }

    return amenity;
  }

  @Post('amenities')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  createAmenity(@Body() input: AmenityDto) {
    return this.syncService.createAmenity(input);
  }

  @Put('cities/:id')
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  updateCity(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
    @Body() input: CityDto,
  ) {
    return this.syncService.updateCity(id, requireVersion(version), input);
  }

  @Delete('cities/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  deleteCity(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
  ) {
    return this.syncService.deleteCity(id, requireVersion(version));
  }

  @Put('amenities/:id')
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  updateAmenity(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
    @Body() input: AmenityDto,
  ) {
    return this.syncService.updateAmenity(id, requireVersion(version), input);
  }

  @Delete('amenities/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  deleteAmenity(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
  ) {
    return this.syncService.deleteAmenity(id, requireVersion(version));
  }

  @Get('categories')
  async listCategories() {
    return { items: await this.catalogService.listCategories() };
  }

  @Get('categories/:id')
  async getCategory(@Param('id', ParseUUIDPipe) id: string) {
    const category = await this.catalogService.getCategory(id);

    if (!category) {
      throw new NotFoundException('Kategorija nije pronađena.');
    }

    return category;
  }

  @Post('categories')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  createCategory(@Body() input: CategoryDto) {
    return this.syncService.createCategory(input);
  }

  @Put('categories/:id')
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  updateCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
    @Body() input: CategoryDto,
  ) {
    return this.syncService.updateCategory(id, requireVersion(version), input);
  }

  @Delete('categories/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  deleteCategory(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
  ) {
    return this.syncService.deleteCategory(id, requireVersion(version));
  }

  @Get('attractions')
  @ApiQuery({ name: 'cityId', required: false, type: String })
  @ApiQuery({ name: 'categoryId', required: false, type: String })
  async listAttractions(
    @Query('cityId') cityId?: string,
    @Query('categoryId') categoryId?: string,
  ) {
    if (
      cityId !== undefined &&
      (!isUUID(cityId) || !(await this.catalogService.getCity(cityId)))
    ) {
      throw new UnprocessableEntityException('Grad ne postoji.');
    }

    if (
      categoryId !== undefined &&
      (!isUUID(categoryId) ||
        !(await this.catalogService.getCategory(categoryId)))
    ) {
      throw new UnprocessableEntityException('Kategorija ne postoji.');
    }

    return {
      items: await this.catalogService.listAttractions(cityId, categoryId),
    };
  }

  @Get('attractions/:id')
  async getAttraction(@Param('id', ParseUUIDPipe) id: string) {
    const attraction = await this.catalogService.getAttraction(id);

    if (!attraction) {
      throw new NotFoundException('Znamenitost nije pronađena.');
    }

    return attraction;
  }

  @Post('attractions')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  createAttraction(@Body() input: AttractionDto) {
    return this.syncService.createAttraction(input);
  }

  @Put('attractions/:id')
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  updateAttraction(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
    @Body() input: AttractionDto,
  ) {
    return this.syncService.updateAttraction(
      id,
      requireVersion(version),
      input,
    );
  }

  @Delete('attractions/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiHeader({ name: 'If-Match', required: true, example: '1' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(['ADMIN'])
  deleteAttraction(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('if-match') version: string,
  ) {
    return this.syncService.deleteAttraction(id, requireVersion(version));
  }
}
