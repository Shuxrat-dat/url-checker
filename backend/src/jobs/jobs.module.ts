import { Module } from '@nestjs/common';
import { JobsController } from './jobs.controller';
import { JobsProcessor } from './jobs.processor';
import { JobsService } from './jobs.service';
import { JobsStorage } from './jobs.storage';

@Module({
  controllers: [JobsController],
  providers: [JobsService, JobsStorage, JobsProcessor],
})
export class JobsModule {}
