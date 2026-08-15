import { Injectable } from '@nestjs/common';
import { Job } from './jobs.types';

@Injectable()
export class JobsStorage {
  private readonly jobs = new Map<string, Job>();

  create(job: Job): Job {
    this.jobs.set(job.id, job);
    return job;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  getAll(): Job[] {
    return Array.from(this.jobs.values());
  }
}
