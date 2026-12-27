import {
  BadRequestException,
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
import { AisleOrientation, StorageUnitType } from '@prisma/client';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import {
  CreateAisleDto,
  CreateStorageUnitDto,
  UpdateAisleMapDto,
  UpdateStorageUnitMapDto,
} from './dto/locations.dto';
import { LocationsService } from './locations.service';

@Controller('locations')
@UseGuards(RolesGuard)
export class LocationsController {
  constructor(private readonly locationsService: LocationsService) {}

  @Get('tree')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  getTree(@Query('all') all?: string) {
    return this.locationsService.getHierarchyTree(all === 'true');
  }

  @Get('zones')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  listZones() {
    return this.locationsService.listZoneLevels();
  }

  @Get('map')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  getMap(@Query('zoneLevelId') zoneLevelId: string) {
    if (!zoneLevelId?.trim()) {
      throw new BadRequestException('zoneLevelId es obligatorio');
    }
    return this.locationsService.getFloorMap(zoneLevelId);
  }

  @Patch('zones/:id/entrance')
  @Roles(UserRole.ADMIN)
  updateEntrance(
    @Param('id') id: string,
    @Body() body: { entranceX: number; entranceY: number },
  ) {
    return this.locationsService.updateZoneEntrance(id, body);
  }

  @Delete('zones/:id/entrance')
  @Roles(UserRole.ADMIN)
  clearEntrance(@Param('id') id: string) {
    return this.locationsService.clearZoneEntrance(id);
  }

  @Patch('storage-units/:id/map')
  @Roles(UserRole.ADMIN)
  updateMap(@Param('id') id: string, @Body() body: UpdateStorageUnitMapDto) {
    return this.locationsService.updateStorageUnitMap(id, body);
  }

  @Post('aisles')
  @Roles(UserRole.ADMIN)
  createAisle(@Body() body: CreateAisleDto) {
    return this.locationsService.createAisle(body);
  }

  @Post('storage-units')
  @Roles(UserRole.ADMIN)
  createStorageUnit(@Body() body: CreateStorageUnitDto) {
    return this.locationsService.createStorageUnit(body);
  }

  @Patch('aisles/:id/map')
  @Roles(UserRole.ADMIN)
  updateAisleMap(@Param('id') id: string, @Body() body: UpdateAisleMapDto) {
    return this.locationsService.updateAisleMap(id, body);
  }

  @Get('shelf/:fullCode')
  @Roles(UserRole.ADMIN, UserRole.ARMADOR, UserRole.VALIDADOR)
  findByFullCode(@Param('fullCode') fullCode: string) {
    return this.locationsService.findShelfByFullCode(fullCode);
  }

  @Post('ensure')
  @Roles(UserRole.ADMIN)
  ensure(
    @Body()
    body: {
      warehouseCode: string;
      warehouseName?: string;
      zoneCode: string;
      zoneName?: string;
      aisleCode: string;
      aisleName?: string;
      aisleOrientation?: AisleOrientation;
      unitCode: string;
      unitName?: string;
      unitType?: StorageUnitType;
      shelfCode: string;
      warehouseSort?: number;
      zoneSort?: number;
      aisleSort?: number;
      unitSort?: number;
      shelfSort?: number;
    },
  ) {
    return this.locationsService.ensureLocationPath(body);
  }

  @Delete('shelf/:fullCode')
  @Roles(UserRole.ADMIN)
  deactivate(@Param('fullCode') fullCode: string) {
    return this.locationsService.deactivateShelf(fullCode);
  }
}
