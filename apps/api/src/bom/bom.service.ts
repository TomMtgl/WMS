import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class BomService {
  constructor(private readonly prisma: PrismaService) {}

  findByLineId(lineId: string) {
    return this.prisma.bomItem.findMany({
      where: { lineId },
      include: { supply: true },
      orderBy: { supply: { sku: 'asc' } },
    });
  }
}
