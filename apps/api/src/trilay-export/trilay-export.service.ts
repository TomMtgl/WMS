import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderStatus } from '@wms/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class TrilayExportService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Converts line-control quantities using Supply.trilayConversionFactor.
   * Formula: cantidad_control_linea * factor_conversion_trilay
   */
  async buildExportPayload(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        line: true,
        items: {
          include: {
            supply: true,
            rolls: { orderBy: { rollIndex: 'asc' } },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException(`Order ${orderId} not found`);
    }

    if (
      order.status !== OrderStatus.CONTROL_LINEA &&
      order.status !== OrderStatus.EXPORTADO_TRILAY
    ) {
      throw new BadRequestException(
        `Order must be in CONTROL_LINEA (or already EXPORTADO_TRILAY); current=${order.status}`,
      );
    }

    const lines = order.items.map((item) => {
      const controlQty = Number(item.finalLineControlQuantity ?? 0);
      const factor = Number(item.supply.trilayConversionFactor);
      const trilayQty = controlQty * factor;

      return {
        sku: item.supply.sku,
        name: item.supply.name,
        unit: item.supply.unit,
        trilayUnit: item.supply.trilayUnit,
        lineControlQuantity: controlQty,
        conversionFactor: factor,
        trilayQuantity: trilayQty,
        isVariable: item.supply.isVariable,
        rolls: item.rolls.map((r) => ({
          rollIndex: r.rollIndex,
          lineControlVal: r.lineControlVal != null ? Number(r.lineControlVal) : null,
          trilayVal:
            r.lineControlVal != null
              ? Number(r.lineControlVal) * factor
              : null,
        })),
      };
    });

    let status = order.status;
    if (order.status === OrderStatus.CONTROL_LINEA) {
      await this.prisma.order.update({
        where: { id: order.id },
        data: { status: OrderStatus.EXPORTADO_TRILAY },
      });
      status = OrderStatus.EXPORTADO_TRILAY;
    }

    return {
      orderId: order.id,
      line: order.line.name,
      status,
      exportedAt: new Date().toISOString(),
      items: lines,
    };
  }
}
