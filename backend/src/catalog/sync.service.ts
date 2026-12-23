import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
  ServiceUnavailableException,
} from '@nestjs/common';

import { InventoryService } from '../inventory/inventory.service';
import { CatalogService } from './catalog.service';
import type { CityInput } from './catalog.service';

@Injectable()
export class SyncService {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly catalogService: CatalogService,
  ) {}

  private async changeCatalog<T>(
    operation: string,
    resourceId: string,
    change: () => Promise<T>,
  ): Promise<T> {
    const token = await this.inventoryService.acquireCatalogGate(
      operation,
      resourceId,
    );

    let result: T;

    try {
      result = await change();
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof NotFoundException ||
        error instanceof ConflictException ||
        error instanceof UnprocessableEntityException
      ) {
        await this.inventoryService.abortCatalogGate(token);
        throw error;
      }

      throw new ServiceUnavailableException(
        'Izmena kataloga nije uspela. Potrebna je provera stanja.',
      );
    }

    await this.inventoryService.publishCatalogChange(token);

    return result;
  }

  createCity(input: CityInput) {
    return this.changeCatalog('CREATE_CITY', 'new-city', () =>
      this.catalogService.createCity(input),
    );
  }

  updateCity(id: string, version: number, input: CityInput) {
    return this.changeCatalog('UPDATE_CITY', id, () =>
      this.catalogService.updateCity(id, version, input),
    );
  }

  deleteCity(id: string, version: number) {
    return this.changeCatalog('DELETE_CITY', id, () =>
      this.catalogService.deleteCity(id, version),
    );
  }

  createAmenity(input: { name: string }) {
    return this.changeCatalog('CREATE_AMENITY', 'new-amenity', () =>
      this.catalogService.createAmenity(input),
    );
  }

  updateAmenity(id: string, version: number, input: { name: string }) {
    return this.changeCatalog('UPDATE_AMENITY', id, () =>
      this.catalogService.updateAmenity(id, version, input),
    );
  }

  deleteAmenity(id: string, version: number) {
    return this.changeCatalog('DELETE_AMENITY', id, () =>
      this.catalogService.deleteAmenity(id, version),
    );
  }
}
