import { Module } from '@nestjs/common';
import { LocationsModule } from '../locations/locations.module';
import { MasterImportController } from './master-import.controller';
import { MasterImportService } from './master-import.service';

@Module({
  imports: [LocationsModule],
  controllers: [MasterImportController],
  providers: [MasterImportService],
  exports: [MasterImportService],
})
export class MasterImportModule {}
