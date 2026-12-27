import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { UserRole } from '@wms/shared';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { InventoryService } from './inventory.service';

@Controller('inventory')
@UseGuards(RolesGuard)
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get('search')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  search(
    @Query('query') query = '',
    @Query('storageUnitId') storageUnitId?: string,
  ) {
    return this.inventoryService.search(query, storageUnitId);
  }
}
