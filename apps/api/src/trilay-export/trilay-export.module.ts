import { Module } from '@nestjs/common';
import { TrilayExportController } from './trilay-export.controller';
import { TrilayExportService } from './trilay-export.service';

@Module({
  controllers: [TrilayExportController],
  providers: [TrilayExportService],
  exports: [TrilayExportService],
})
export class TrilayExportModule {}
