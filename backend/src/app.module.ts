import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { StorageModule } from './storage/storage.module';
import { VideoModule } from './video/video.module';
import { JobsModule } from './jobs/jobs.module';
import { PresetsModule } from './presets/presets.module';
import { SystemModule } from './system/system.module';
import { LoggingModule } from './logging/logging.module';

@Module({
  imports: [
    PrismaModule,
    StorageModule,
    LoggingModule,
    VideoModule,
    JobsModule,
    PresetsModule,
    SystemModule,
  ],
})
export class AppModule {}
