import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Decimal } from '@prisma/client/runtime/library';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LinesService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(activeOnly = true) {
    return this.prisma.line.findMany({
      where: activeOnly ? { active: true } : undefined,
      orderBy: { name: 'asc' },
      include: {
        bomItems: {
          include: { supply: true },
          orderBy: { supply: { sku: 'asc' } },
        },
      },
      take: 200,
    });
  }

  async findOne(id: string) {
    const line = await this.prisma.line.findUnique({
      where: { id },
      include: {
        bomItems: {
          include: { supply: true },
          orderBy: { supply: { sku: 'asc' } },
        },
      },
    });
    if (!line) throw new NotFoundException(`Línea ${id} no encontrada`);
    return line;
  }

  async create(name: string, active = true) {
    const trimmed = name.trim();
    if (!trimmed) throw new BadRequestException('El nombre es obligatorio');
    const existing = await this.prisma.line.findUnique({
      where: { name: trimmed },
    });
    if (existing) {
      throw new BadRequestException(`Ya existe la línea "${trimmed}"`);
    }
    return this.prisma.line.create({
      data: { name: trimmed, active },
      include: { bomItems: { include: { supply: true } } },
    });
  }

  async update(
    id: string,
    data: { name?: string; active?: boolean },
  ) {
    await this.findOne(id);
    const name = data.name?.trim();
    if (name != null) {
      const clash = await this.prisma.line.findFirst({
        where: { name, NOT: { id } },
      });
      if (clash) {
        throw new BadRequestException(`Ya existe la línea "${name}"`);
      }
    }
    return this.prisma.line.update({
      where: { id },
      data: {
        ...(name != null ? { name } : {}),
        ...(data.active != null ? { active: data.active } : {}),
      },
      include: {
        bomItems: {
          include: { supply: true },
          orderBy: { supply: { sku: 'asc' } },
        },
      },
    });
  }

  async upsertBomItem(lineId: string, supplyId: string, baseQuantity: number) {
    await this.findOne(lineId);
    const supply = await this.prisma.supply.findUnique({
      where: { id: supplyId },
    });
    if (!supply) {
      throw new NotFoundException(`Insumo ${supplyId} no encontrado`);
    }
    if (!(baseQuantity > 0)) {
      throw new BadRequestException('cantidad_base debe ser > 0');
    }

    await this.prisma.bomItem.upsert({
      where: {
        lineId_supplyId: { lineId, supplyId },
      },
      update: { baseQuantity: new Decimal(baseQuantity) },
      create: {
        lineId,
        supplyId,
        baseQuantity: new Decimal(baseQuantity),
      },
    });

    return this.findOne(lineId);
  }

  async removeBomItem(lineId: string, bomItemId: string) {
    const item = await this.prisma.bomItem.findFirst({
      where: { id: bomItemId, lineId },
    });
    if (!item) {
      throw new NotFoundException('Ítem BOM no encontrado en esta línea');
    }
    await this.prisma.bomItem.delete({ where: { id: bomItemId } });
    return this.findOne(lineId);
  }
}
