import { Injectable, NotFoundException } from '@nestjs/common';
import { JobsProcessor } from './jobs.processor';
import { JobsStorage } from './jobs.storage';
import {
  CreateJobResponse,
  Job,
  JobDetails,
  JobSummary,
  UrlCheck,
  UrlCheckStatus,
} from './jobs.types';

const PROCESSED_STATUSES: UrlCheckStatus[] = [
  'success',
  'error',
  'cancelled',
];

@Injectable()
export class JobsService {
  constructor(
    private readonly jobsStorage: JobsStorage,
    private readonly jobsProcessor: JobsProcessor,
  ) {}

  create(urls: string[]): CreateJobResponse {
    const job: Job = {
      id: crypto.randomUUID(),
      createdAt: new Date(),
      status: 'pending',
      cancelled: false,
      urls: urls.map((url) => this.createUrlCheck(url)),
    };

    this.jobsStorage.create(job);
    this.jobsProcessor.start(job.id);

    return { jobId: job.id };
  }

  findAll(): JobSummary[] {
    return this.jobsStorage
      .getAll()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((job) => this.toSummary(job));
  }

  findOne(id: string): JobDetails {
    return this.toDetails(this.getJobOrThrow(id));
  }

  cancel(id: string): JobDetails {
    const job = this.getJobOrThrow(id);
    this.jobsProcessor.cancel(id);
    return this.toDetails(job);
  }

  private getJobOrThrow(id: string): Job {
    const job = this.jobsStorage.get(id);
    if (!job) {
      throw new NotFoundException('Задание не найдено');
    }

    return job;
  }

  private toSummary(job: Job): JobSummary {
    return {
      id: job.id,
      createdAt: job.createdAt,
      status: job.status,
      urlCount: job.urls.length,
      successCount: job.urls.filter((item) => item.status === 'success').length,
      errorCount: job.urls.filter((item) => item.status === 'error').length,
    };
  }

  private toDetails(job: Job): JobDetails {
    return {
      id: job.id,
      createdAt: job.createdAt,
      status: job.status,
      progress: {
        processed: job.urls.filter((item) =>
          PROCESSED_STATUSES.includes(item.status),
        ).length,
        total: job.urls.length,
      },
      urls: job.urls.map((item) => ({ ...item })),
    };
  }

  private createUrlCheck(url: string): UrlCheck {
    return {
      id: crypto.randomUUID(),
      url,
      status: 'pending',
      httpStatus: null,
      error: null,
      startedAt: null,
      finishedAt: null,
      duration: null,
    };
  }
}
