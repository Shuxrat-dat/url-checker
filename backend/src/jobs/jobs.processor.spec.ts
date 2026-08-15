process.env.URL_CHECK_MAX_DELAY_MS = '0';
process.env.HTTP_TIMEOUT_MS = '2000';

import { JobsProcessor } from './jobs.processor';
import { JobsStorage } from './jobs.storage';
import { Job } from './jobs.types';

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
    expect(job.urls.every((item) => item.status === 'success')).toBe(true);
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
