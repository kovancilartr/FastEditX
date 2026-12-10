import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { JobsService } from './jobs.service';
import { AiStudioService } from './ai-studio.service';
import { VideoModule } from '../video/video.module';

@Module({
  imports: [VideoModule],
  controllers: [JobsController],
  providers: [JobsService, AiStudioService],
})
export class JobsModule {}
