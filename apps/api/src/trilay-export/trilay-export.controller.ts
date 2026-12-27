import { Controller, Param, Post, UseGuards } from '@nestjs/common';
import { UserRole } from '@wms/shared';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import { TrilayExportService } from './trilay-export.service';

@Controller('trilay-export')
@UseGuards(RolesGuard)
export class TrilayExportController {
  constructor(private readonly trilayExportService: TrilayExportService) {}

  @Post(':orderId')
  @Roles(UserRole.ADMIN, UserRole.EXPORTADOR)
  export(@Param('orderId') orderId: string) {
    return this.trilayExportService.buildExportPayload(orderId);
  }
}
