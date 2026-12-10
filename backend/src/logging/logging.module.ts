import { Global, Module } from '@nestjs/common';
import { JobLoggerService } from './job-logger.service';

@Global()
@Module({
  providers: [JobLoggerService],
  exports: [JobLoggerService],
})
export class LoggingModule {}
