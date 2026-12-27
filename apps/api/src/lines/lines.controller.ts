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
import { LinesService } from './lines.service';

@Controller('lines')
@UseGuards(RolesGuard)
export class LinesController {
  constructor(private readonly linesService: LinesService) {}

  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  findAll(@Query('all') all?: string) {
    return this.linesService.findAll(all !== 'true');
  }

  @Get(':id')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  findOne(@Param('id') id: string) {
    return this.linesService.findOne(id);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(@Body() body: { name: string; active?: boolean }) {
    return this.linesService.create(body.name, body.active ?? true);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(
    @Param('id') id: string,
    @Body() body: { name?: string; active?: boolean },
  ) {
    return this.linesService.update(id, body);
  }

  @Post(':id/bom')
  @Roles(UserRole.ADMIN)
  upsertBom(
    @Param('id') id: string,
    @Body() body: { supplyId: string; baseQuantity: number },
  ) {
    return this.linesService.upsertBomItem(
      id,
      body.supplyId,
      body.baseQuantity,
    );
  }

  @Delete(':id/bom/:bomItemId')
  @Roles(UserRole.ADMIN)
  removeBom(
    @Param('id') id: string,
    @Param('bomItemId') bomItemId: string,
  ) {
    return this.linesService.removeBomItem(id, bomItemId);
  }
}
