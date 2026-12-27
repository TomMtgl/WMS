import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { UserRole } from '@wms/shared';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { BomService } from './bom.service';

@Controller('bom')
@UseGuards(RolesGuard)
export class BomController {
  constructor(private readonly bomService: BomService) {}

  @Get('line/:lineId')
  @Roles(UserRole.ADMIN, UserRole.ARMADOR, UserRole.VALIDADOR, UserRole.EXPORTADOR)
  findByLine(@Param('lineId') lineId: string) {
    return this.bomService.findByLineId(lineId);
  }
}
