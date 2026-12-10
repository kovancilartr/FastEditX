import { Module } from '@nestjs/common';
import { AudioFilterService } from './audio-filter.service';
import { ColorFilterService } from './color-filter.service';
import { SubtitleAssService } from './subtitle-ass.service';
import { TimelineSegmentService } from './timeline-segment.service';
import { TransitionBuilderService } from './transition-builder.service';
import { VideoProcessorService } from './video-processor.service';

@Module({
  providers: [
    AudioFilterService,
    ColorFilterService,
    SubtitleAssService,
    TimelineSegmentService,
    TransitionBuilderService,
    VideoProcessorService,
  ],
  exports: [
    AudioFilterService,
    ColorFilterService,
    SubtitleAssService,
    TimelineSegmentService,
    TransitionBuilderService,
    VideoProcessorService,
  ],
})
export class VideoModule {}
