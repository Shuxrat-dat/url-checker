process.env.URL_CHECK_MAX_DELAY_MS = '0';
process.env.HTTP_TIMEOUT_MS = '2000';

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { JobDetails } from './../src/jobs/jobs.types';

describe('Jobs (e2e)', () => {
  let app: INestApplication<App>;
  const originalFetch = global.fetch;

  beforeEach(async () => {
    global.fetch = jest.fn().mockResolvedValue({ status: 200 }) as typeof fetch;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    global.fetch = originalFetch;
    await app.close();
  });

  it('GET /health returns ok', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'ok' });
  });

  it('POST /api/jobs creates a job', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/jobs')
      .send({ urls: ['https://example.com', 'https://google.com'] })
      .expect(201);

    expect(response.body.jobId).toEqual(expect.any(String));
  });

  it('POST /api/jobs rejects an empty url list', async () => {
    await request(app.getHttpServer())
      .post('/api/jobs')
      .send({ urls: [] })
      .expect(400);
  });

  it('GET /api/jobs returns a job list', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/jobs')
      .send({ urls: ['https://example.com'] })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get('/api/jobs')
      .expect(200);

    expect(response.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: created.body.jobId,
          status: expect.any(String),
          urlCount: 1,
          successCount: expect.any(Number),
          errorCount: expect.any(Number),
        }),
      ]),
    );
  });

  it('GET /api/jobs/:id returns job details', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/jobs')
      .send({ urls: ['https://example.com'] })
      .expect(201);

    const response = await request(app.getHttpServer())
      .get(`/api/jobs/${created.body.jobId}`)
      .expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({
        id: created.body.jobId,
        progress: expect.objectContaining({
          total: 1,
        }),
        urls: [
          expect.objectContaining({
            url: 'https://example.com',
            status: expect.any(String),
          }),
        ],
      }),
    );
  });

  it('GET /api/jobs/:id returns 404 for a missing job', async () => {
    await request(app.getHttpServer())
      .get('/api/jobs/00000000-0000-0000-0000-000000000000')
      .expect(404);
  });

  it('DELETE /api/jobs/:id cancels a job', async () => {
    global.fetch = jest.fn().mockImplementation((_url, init: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    }) as typeof fetch;

    const created = await request(app.getHttpServer())
      .post('/api/jobs')
      .send({
        urls: [
          'https://example.com/1',
          'https://example.com/2',
          'https://example.com/3',
        ],
      })
      .expect(201);

    const response = await request(app.getHttpServer())
      .delete(`/api/jobs/${created.body.jobId}`)
      .expect(200);

    expect(response.body.status).toBe('cancelled');
    expect(
      response.body.urls.every(
        (item: { status: string }) =>
          item.status === 'cancelled' || item.status === 'in_progress',
      ),
    ).toBe(true);
  });

  it('checks a URL and stores HTTP status', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/jobs')
      .send({ urls: ['https://example.com'] })
      .expect(201);

    const details = await waitForJob(
      app,
      created.body.jobId,
      (job) => job.status === 'completed',
    );

    expect(details.urls[0].status).toBe('success');
    expect(details.urls[0].httpStatus).toBe(200);
    expect(details.status).toBe('completed');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://example.com',
      expect.objectContaining({ method: 'HEAD' }),
    );
  });

  it('stores a request error and completes the job', async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error('ECONNREFUSED')) as typeof fetch;

    const created = await request(app.getHttpServer())
      .post('/api/jobs')
      .send({ urls: ['https://invalid.example'] })
      .expect(201);

    const details = await waitForJob(
      app,
      created.body.jobId,
      (job) => job.status === 'completed',
    );

    expect(details.urls[0].status).toBe('error');
    expect(details.urls[0].error).toBe('ECONNREFUSED');
    expect(details.status).toBe('completed');
  });
});

async function waitForJob(
  app: INestApplication<App>,
  jobId: string,
  predicate: (job: JobDetails) => boolean,
  timeoutMs = 4000,
): Promise<JobDetails> {
  const startedAt = Date.now();

  while (Date.now() - startedAt < timeoutMs) {
    const response = await request(app.getHttpServer()).get(
      `/api/jobs/${jobId}`,
    );
    const job = response.body as JobDetails;
    if (predicate(job)) {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }

  throw new Error(`Timed out waiting for job ${jobId}`);
}
