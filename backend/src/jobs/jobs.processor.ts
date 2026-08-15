import { Injectable } from '@nestjs/common';
import { JobsStorage } from './jobs.storage';
import { Job, UrlCheck, UrlCheckStatus } from './jobs.types';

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
  private readonly abortControllers = new Map<string, AbortController>();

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

      if (urlCheck.status === 'in_progress') {
        this.abortControllers.get(urlCheck.id)?.abort();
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
    this.abortControllers.set(urlCheck.id, controller);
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
    } catch (err) {
      if (job.cancelled) {
        resultStatus = 'cancelled';
      } else if (isAbortError(err)) {
        resultStatus = 'error';
        error = 'Превышено время ожидания';
      } else {
        resultStatus = 'error';
        error = toErrorMessage(err);
      }
    } finally {
      clearTimeout(timeoutId);
    }

    urlCheck.finishedAt = new Date();
    urlCheck.duration =
      urlCheck.finishedAt.getTime() - urlCheck.startedAt.getTime();

    await delay(randomDelayMs(this.maxDelayMs), controller.signal);
    this.abortControllers.delete(urlCheck.id);

    if (resultStatus === 'cancelled') {
      urlCheck.status = 'cancelled';
      return;
    }

    urlCheck.status = resultStatus;
    urlCheck.httpStatus = httpStatus;
    urlCheck.error = error;
  }
}

function randomDelayMs(maxDelayMs: number): number {
  if (maxDelayMs <= 0) {
    return 0;
  }

  return Math.floor(Math.random() * (maxDelayMs + 1));
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const timeoutId = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timeoutId);
        resolve();
      },
      { once: true },
    );
  });
}

function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name: string }).name === 'AbortError'
  );
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }

  return 'Ошибка сети';
}
