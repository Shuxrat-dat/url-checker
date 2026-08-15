process.env.URL_CHECK_MAX_DELAY_MS = '0';
process.env.HTTP_TIMEOUT_MS = '2000';

import { JobsProcessor } from './jobs.processor';
import { JobsStorage } from './jobs.storage';
import { Job } from './jobs.types';
import {
  randomDelayMs,
  resultFromHttpStatus,
  waitBeforeSave,
} from './url-check.utils';

describe('url-check.utils', () => {
  it('treats HTTP 200 as success', () => {
    expect(resultFromHttpStatus(200)).toEqual({
      status: 'success',
      error: null,
    });
  });

  it('treats HTTP 404 as error and keeps the status code in the message', () => {
    const result = resultFromHttpStatus(404);
    expect(result.status).toBe('error');
    expect(result.error).toContain('404');
  });

  it('treats HTTP 500 as error and keeps the status code in the message', () => {
    const result = resultFromHttpStatus(500);
    expect(result.status).toBe('error');
    expect(result.error).toContain('500');
  });

  it('does not wait when delay is 0', async () => {
    const startedAt = Date.now();
    await waitBeforeSave(randomDelayMs(0));
    expect(Date.now() - startedAt).toBeLessThan(50);
  });
});

describe('JobsProcessor', () => {
  const originalFetch = global.fetch;
  let storage: JobsStorage;
  let processor: JobsProcessor;

  beforeEach(() => {
    storage = new JobsStorage();
    processor = new JobsProcessor(storage);
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('does not run more than 5 HEAD requests at once', async () => {
    let current = 0;
    let maxConcurrent = 0;

    global.fetch = jest.fn().mockImplementation(async () => {
      current += 1;
      maxConcurrent = Math.max(maxConcurrent, current);
      await new Promise((resolve) => setTimeout(resolve, 40));
      current -= 1;
      return { status: 200 };
    }) as typeof fetch;

    const job = createJob(12);
    storage.create(job);
    processor.start(job.id);

    await waitUntil(() => job.status === 'completed');

    expect(maxConcurrent).toBeLessThanOrEqual(5);
    expect(maxConcurrent).toBe(5);
    expect(global.fetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ method: 'HEAD' }),
    );
  });

  it('stores HTTP 404 as error and keeps httpStatus', async () => {
    global.fetch = jest.fn().mockResolvedValue({ status: 404 }) as typeof fetch;

    const job = createJob(1);
    storage.create(job);
    processor.start(job.id);

    await waitUntil(() => job.status === 'completed');

    expect(job.urls[0].status).toBe('error');
    expect(job.urls[0].httpStatus).toBe(404);
    expect(job.urls[0].error).toContain('404');
  });

  it('stores HTTP 500 as error and keeps httpStatus', async () => {
    global.fetch = jest.fn().mockResolvedValue({ status: 500 }) as typeof fetch;

    const job = createJob(1);
    storage.create(job);
    processor.start(job.id);

    await waitUntil(() => job.status === 'completed');

    expect(job.urls[0].status).toBe('error');
    expect(job.urls[0].httpStatus).toBe(500);
    expect(job.urls[0].error).toContain('500');
  });

  it('stores a network failure as error', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('fetch failed')) as typeof fetch;

    const job = createJob(1);
    storage.create(job);
    processor.start(job.id);

    await waitUntil(() => job.status === 'completed');

    expect(job.urls[0].status).toBe('error');
    expect(job.urls[0].httpStatus).toBeNull();
    expect(job.urls[0].error).toBe('Ошибка сети');
  });

  it('cancels pending URLs and keeps job cancelled', async () => {
    global.fetch = jest.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ status: 200 }), 80);
        }),
    ) as typeof fetch;

    const job = createJob(8);
    storage.create(job);
    processor.start(job.id);

    await new Promise((resolve) => setTimeout(resolve, 20));
    processor.cancel(job.id);

    expect(job.status).toBe('cancelled');
    expect(job.urls.some((item) => item.status === 'pending')).toBe(false);
    expect(
      job.urls.filter((item) => item.status === 'cancelled').length,
    ).toBeGreaterThan(0);

    await waitUntil(
      () => !job.urls.some((item) => item.status === 'in_progress'),
    );

    expect(job.status).toBe('cancelled');
    expect(job.urls.every((item) => item.status !== 'pending')).toBe(true);
  });
});

function createJob(urlCount: number): Job {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date(),
    status: 'pending',
    cancelled: false,
    urls: Array.from({ length: urlCount }, (_, index) => ({
      id: crypto.randomUUID(),
      url: `https://example.com/${index}`,
      status: 'pending',
      httpStatus: null,
      error: null,
      startedAt: null,
      finishedAt: null,
      duration: null,
    })),
  };
}

async function waitUntil(
  predicate: () => boolean,
  timeoutMs = 4000,
): Promise<void> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Timed out waiting for processor');
}
