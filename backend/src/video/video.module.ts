import { Module } from '@nestjs/common';
import { AudioFilterService } from './audio-filter.service';
import { TimelineSegmentService } from './timeline-segment.service';
import { VideoProcessorService } from './video-processor.service';

@Module({
  providers: [AudioFilterService, TimelineSegmentService, VideoProcessorService],
  exports: [AudioFilterService, TimelineSegmentService, VideoProcessorService],
})
export class VideoModule {}
