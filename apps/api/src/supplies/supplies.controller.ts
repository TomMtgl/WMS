import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { UserRole } from '@wms/shared';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { SuppliesService } from './supplies.service';

@Controller('supplies')
@UseGuards(RolesGuard)
export class SuppliesController {
  constructor(private readonly suppliesService: SuppliesService) {}

  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  findAll(@Query('all') all?: string) {
    return this.suppliesService.findAll(all !== 'true');
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(
    @Body()
    body: {
      sku: string;
      name: string;
      unit?: string;
      supplierCode?: string;
      isVariable?: boolean;
      description?: string;
    },
  ) {
    return this.suppliesService.createSupply(body);
  }

  @Patch(':sku/location')
  @Roles(UserRole.ADMIN)
  assignLocation(
    @Param('sku') sku: string,
    @Body()
    body: {
      fullCode: string;
      quantity?: number;
      lotNumber?: string;
      proveedor?: string;
      setAsDefault?: boolean;
    },
  ) {
    return this.suppliesService.assignLocation({
      sku,
      fullCode: body.fullCode,
      quantity: body.quantity,
      lotNumber: body.lotNumber,
      proveedor: body.proveedor,
      setAsDefault: body.setAsDefault,
    });
  }

  @Delete(':sku/location')
  @Roles(UserRole.ADMIN)
  removeLocation(
    @Param('sku') sku: string,
    @Query('fullCode') fullCode: string,
    @Query('lotNumber') lotNumber?: string,
    @Query('proveedor') proveedor?: string,
  ) {
    return this.suppliesService.removeLocation({
      sku,
      fullCode,
      lotNumber,
      proveedor,
    });
  }

  @Get(':sku')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  findBySku(@Param('sku') sku: string) {
    return this.suppliesService.findBySku(sku);
  }
}
