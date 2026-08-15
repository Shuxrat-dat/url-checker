import { Injectable } from '@nestjs/common';
import { JobsStorage } from './jobs.storage';
import { Job, UrlCheck, UrlCheckStatus } from './jobs.types';
import {
  isAbortError,
  randomDelayMs,
  resultFromHttpStatus,
  toNetworkErrorMessage,
  waitBeforeSave,
} from './url-check.utils';

const MAX_CONCURRENT = 5;
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_DELAY_MS = 10_000;

@Injectable()
export class JobsProcessor {
  private readonly timeoutMs = Number(
    process.env.HTTP_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS,
  );
  private readonly maxDelayMs = Number(
    process.env.URL_CHECK_MAX_DELAY_MS ?? DEFAULT_MAX_DELAY_MS,
  );

  constructor(private readonly jobsStorage: JobsStorage) {}

  start(jobId: string): void {
    void this.processJob(jobId);
  }

  cancel(jobId: string): void {
    const job = this.jobsStorage.get(jobId);
    if (!job) {
      return;
    }

    if (
      job.status === 'completed' ||
      job.status === 'failed' ||
      job.status === 'cancelled'
    ) {
      return;
    }

    job.cancelled = true;
    job.status = 'cancelled';

    for (const urlCheck of job.urls) {
      if (urlCheck.status === 'pending') {
        urlCheck.status = 'cancelled';
      }
    }
  }

  private async processJob(jobId: string): Promise<void> {
    const job = this.jobsStorage.get(jobId);
    if (!job || job.cancelled) {
      return;
    }

    job.status = 'in_progress';

    try {
      await this.runWithConcurrency(job);
      job.status = job.cancelled ? 'cancelled' : 'completed';
    } catch {
      if (!job.cancelled) {
        job.status = 'failed';
      }
    }
  }

  private async runWithConcurrency(job: Job): Promise<void> {
    let nextIndex = 0;

    const worker = async () => {
      while (!job.cancelled) {
        const index = nextIndex++;
        if (index >= job.urls.length) {
          return;
        }

        const urlCheck = job.urls[index];
        if (urlCheck.status !== 'pending') {
          continue;
        }

        await this.checkUrl(job, urlCheck);
      }
    };

    const workerCount = Math.min(MAX_CONCURRENT, job.urls.length);
    await Promise.all(
      Array.from({ length: workerCount }, () => worker()),
    );
  }

  private async checkUrl(job: Job, urlCheck: UrlCheck): Promise<void> {
    if (job.cancelled || urlCheck.status !== 'pending') {
      if (urlCheck.status === 'pending') {
        urlCheck.status = 'cancelled';
      }
      return;
    }

    urlCheck.status = 'in_progress';
    urlCheck.startedAt = new Date();

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    let httpStatus: number | null = null;
    let error: string | null = null;
    let resultStatus: UrlCheckStatus = 'success';

    try {
      const response = await fetch(urlCheck.url, {
        method: 'HEAD',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'url-checker' },
      });
      httpStatus = response.status;
      const classified = resultFromHttpStatus(response.status);
      resultStatus = classified.status;
      error = classified.error;
    } catch (err) {
      if (job.cancelled) {
        resultStatus = 'cancelled';
      } else if (isAbortError(err)) {
        resultStatus = 'error';
        error = 'Превышено время ожидания';
      } else {
        resultStatus = 'error';
        error = toNetworkErrorMessage(err);
      }
    } finally {
      clearTimeout(timeoutId);
    }

    urlCheck.finishedAt = new Date();
    urlCheck.duration =
      urlCheck.finishedAt.getTime() - urlCheck.startedAt.getTime();

    await waitBeforeSave(randomDelayMs(this.maxDelayMs), controller.signal);

    if (httpStatus !== null) {
      urlCheck.status = resultStatus;
      urlCheck.httpStatus = httpStatus;
      urlCheck.error = error;
      return;
    }

    if (job.cancelled) {
      urlCheck.status = 'cancelled';
      return;
    }

    urlCheck.status = resultStatus;
    urlCheck.httpStatus = httpStatus;
    urlCheck.error = error;
  }
}
