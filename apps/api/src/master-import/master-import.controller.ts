import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@wms/shared';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import {
  BomImportRow,
  MasterImportService,
  SupplyImportRow,
} from './master-import.service';

@Controller('master-import')
@UseGuards(RolesGuard)
@Roles(UserRole.ADMIN)
export class MasterImportController {
  constructor(private readonly masterImportService: MasterImportService) {}

  @Post('lines')
  importLines(
    @Body()
    body: { rows: Array<{ nombre: string; activo?: boolean | string }> },
  ) {
    return this.masterImportService.importLines(body.rows ?? []);
  }

  @Post('supplies')
  importSupplies(@Body() body: { rows: SupplyImportRow[] }) {
    return this.masterImportService.importSupplies(body.rows ?? []);
  }

  @Post('bom')
  importBom(@Body() body: { rows: BomImportRow[] }) {
    return this.masterImportService.importBom(body.rows ?? []);
  }
}
