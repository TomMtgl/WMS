import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { OrderStatus, UserRole } from '@wms/shared';
import { Roles } from '../common/roles.decorator';
import { RolesGuard } from '../common/roles.guard';
import {
  CreateOrderDto,
  TransitionOrderDto,
  UpdateArmadoDto,
  UpdateDepotReviewDto,
  UpdateLineControlDto,
} from './dto/orders.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
@UseGuards(RolesGuard)
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Get()
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  findAll(
    @Query('q') q?: string,
    @Query('status') status?: OrderStatus,
    @Query('lineId') lineId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.ordersService.findAll({ q, status, lineId, from, to });
  }

  @Post()
  @Roles(UserRole.ADMIN, UserRole.ARMADOR)
  async create(
    @Body() body: CreateOrderDto,
    @Headers('x-user-email') userEmail?: string,
  ) {
    const createdByUserId = await this.ordersService.resolveUserId(
      body.createdByUserId ?? userEmail,
    );
    return this.ordersService.createFromLine({
      lineId: body.lineId,
      createdByUserId,
      multiplier: body.multiplier,
      isPartial: body.isPartial,
      items: body.items,
    });
  }

  @Get(':id')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  findOne(@Param('id') id: string) {
    return this.ordersService.findOne(id);
  }

  @Get(':id/picking-route')
  @Roles(UserRole.ADMIN, UserRole.ARMADOR, UserRole.VALIDADOR)
  pickingRoute(@Param('id') id: string) {
    return this.ordersService.getPickingRoute(id);
  }

  @Get(':id/maps')
  @Roles(UserRole.ADMIN, UserRole.ARMADOR, UserRole.VALIDADOR)
  orderMaps(@Param('id') id: string) {
    return this.ordersService.getOrderMaps(id);
  }

  @Patch(':id/status')
  @Roles(
    UserRole.ADMIN,
    UserRole.ARMADOR,
    UserRole.VALIDADOR,
    UserRole.EXPORTADOR,
  )
  transition(
    @Param('id') id: string,
    @Body() body: TransitionOrderDto,
    @Headers('x-user-role') roleHeader?: string,
  ) {
    const role = (roleHeader ?? UserRole.ADMIN) as UserRole;
    return this.ordersService.transition(id, body.status, role);
  }

  @Patch(':id/armado')
  @Roles(UserRole.ADMIN, UserRole.ARMADOR)
  updateArmado(@Param('id') id: string, @Body() body: UpdateArmadoDto) {
    return this.ordersService.updateArmado(id, body.items ?? []);
  }

  @Patch(':id/depot-review')
  @Roles(UserRole.ADMIN, UserRole.VALIDADOR)
  updateDepot(@Param('id') id: string, @Body() body: UpdateDepotReviewDto) {
    return this.ordersService.updateDepotReview(id, body.items ?? []);
  }

  @Patch(':id/line-control')
  @Roles(UserRole.ADMIN, UserRole.VALIDADOR)
  updateLineControl(
    @Param('id') id: string,
    @Body() body: UpdateLineControlDto,
  ) {
    return this.ordersService.updateLineControl(id, body.items ?? []);
  }
}
