import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { CreateJobDto } from './dto/create-job.dto';
import { JobsService } from './jobs.service';
import type {
  CreateJobResponse,
  JobDetails,
  JobSummary,
} from './jobs.types';

@Controller('api/jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Post()
  create(@Body() dto: CreateJobDto): CreateJobResponse {
    return this.jobsService.create(dto.urls);
  }

  @Get()
  findAll(): JobSummary[] {
    return this.jobsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string): JobDetails {
    return this.jobsService.findOne(id);
  }

  @Delete(':id')
  cancel(@Param('id') id: string): JobDetails {
    return this.jobsService.cancel(id);
  }
}
