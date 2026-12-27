import { Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module';
import { BomModule } from './bom/bom.module';
import { HealthController } from './health.controller';
import { InventoryModule } from './inventory/inventory.module';
import { LinesModule } from './lines/lines.module';
import { LocationsModule } from './locations/locations.module';
import { MasterImportModule } from './master-import/master-import.module';
import { OrdersModule } from './orders/orders.module';
import { PrismaModule } from './prisma/prisma.module';
import { SuppliesModule } from './supplies/supplies.module';
import { TrilayExportModule } from './trilay-export/trilay-export.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    PrismaModule,
    AuthModule,
    UsersModule,
    LocationsModule,
    InventoryModule,
    SuppliesModule,
    LinesModule,
    BomModule,
    OrdersModule,
    MasterImportModule,
    TrilayExportModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
