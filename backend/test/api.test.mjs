import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const PORT = 3103;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const backendRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

let apiProcess;
let mockServer;
let mockPort = 0;
let inFlight = 0;
let maxInFlight = 0;
let seenHead = false;

before(async () => {
  mockServer = http.createServer((req, res) => {
    if (req.method === 'HEAD') {
      seenHead = true;
    }

    if (req.url === '/hang') {
      return;
    }

    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);

    let statusCode = 200;
    if (req.url === '/missing') {
      statusCode = 404;
    } else if (req.url === '/fail') {
      statusCode = 500;
    }

    setTimeout(() => {
      inFlight -= 1;
      res.writeHead(statusCode);
      res.end();
    }, 40);
  });

  await new Promise((resolve) => {
    mockServer.listen(0, '127.0.0.1', () => {
      const address = mockServer.address();
      mockPort = address.port;
      resolve();
    });
  });

  apiProcess = spawn(process.execPath, ['dist/main.js'], {
    cwd: backendRoot,
    env: {
      ...process.env,
      PORT: String(PORT),
      URL_CHECK_MAX_DELAY_MS: '0',
      HTTP_TIMEOUT_MS: '2000',
      CORS_ORIGIN: 'http://localhost:5173',
    },
    stdio: 'ignore',
  });

  await waitForHealth();
});

after(async () => {
  if (apiProcess) {
    apiProcess.kill();
  }
  if (mockServer) {
    await new Promise((resolve) => mockServer.close(resolve));
  }
});

test('POST /api/jobs creates a job', async () => {
  const response = await fetch(`${BASE_URL}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls: [url('/ok-1'), url('/ok-2')] }),
  });
  const body = await response.json();

  assert.equal(response.status, 201);
  assert.equal(typeof body.jobId, 'string');
});

test('POST /api/jobs rejects an empty url list', async () => {
  const response = await fetch(`${BASE_URL}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls: [] }),
  });

  assert.equal(response.status, 400);
});

test('GET /api/jobs returns a job list', async () => {
  const created = await createJob([url('/list')]);
  const response = await fetch(`${BASE_URL}/api/jobs`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(Array.isArray(body), true);
  assert.equal(
    body.some(
      (job) =>
        job.id === created.jobId &&
        job.urlCount === 1 &&
        'successCount' in job &&
        'errorCount' in job &&
        'createdAt' in job &&
        'status' in job,
    ),
    true,
  );
});

test('GET /api/jobs/:id returns job details', async () => {
  const created = await createJob([url('/details')]);
  const response = await fetch(`${BASE_URL}/api/jobs/${created.jobId}`);
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.id, created.jobId);
  assert.equal(body.progress.total, 1);
  assert.equal(body.urls[0].url, url('/details'));
});

test('GET /api/jobs/:id returns 404 for a missing job', async () => {
  const response = await fetch(
    `${BASE_URL}/api/jobs/00000000-0000-0000-0000-000000000000`,
  );
  assert.equal(response.status, 404);
});

test('DELETE /api/jobs/:id cancels a job and pending URLs', async () => {
  const created = await createJob([
    url('/hang'),
    url('/hang'),
    url('/hang'),
    url('/hang'),
    url('/hang'),
    url('/hang-pending-1'),
    url('/hang-pending-2'),
    url('/hang-pending-3'),
  ]);

  await delay(50);

  const response = await fetch(`${BASE_URL}/api/jobs/${created.jobId}`, {
    method: 'DELETE',
  });
  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, 'cancelled');
  assert.equal(
    body.urls.every((item) => item.status !== 'pending'),
    true,
  );
  assert.equal(
    body.urls.some((item) => item.status === 'cancelled'),
    true,
  );
});

test('HTTP HEAD 200 is stored as success', async () => {
  seenHead = false;
  const created = await createJob([url('/ok')]);
  const details = await waitForJob(
    created.jobId,
    (job) => job.status === 'completed',
  );

  assert.equal(seenHead, true);
  assert.equal(details.urls[0].status, 'success');
  assert.equal(details.urls[0].httpStatus, 200);
  assert.equal(details.status, 'completed');
  assert.equal(details.urls[0].error, null);
});

test('HTTP 404 is stored as error with httpStatus', async () => {
  const created = await createJob([url('/missing')]);
  const details = await waitForJob(
    created.jobId,
    (job) => job.status === 'completed',
  );

  assert.equal(details.urls[0].status, 'error');
  assert.equal(details.urls[0].httpStatus, 404);
  assert.equal(typeof details.urls[0].error, 'string');
  assert.match(details.urls[0].error, /404/);
  assert.equal(details.status, 'completed');
});

test('HTTP 500 is stored as error with httpStatus', async () => {
  const created = await createJob([url('/fail')]);
  const details = await waitForJob(
    created.jobId,
    (job) => job.status === 'completed',
  );

  assert.equal(details.urls[0].status, 'error');
  assert.equal(details.urls[0].httpStatus, 500);
  assert.equal(typeof details.urls[0].error, 'string');
  assert.match(details.urls[0].error, /500/);
});

test('successCount and errorCount follow URL statuses', async () => {
  const created = await createJob([url('/ok-counts'), url('/missing'), url('/fail')]);
  const details = await waitForJob(
    created.jobId,
    (job) => job.status === 'completed',
  );
  const listResponse = await fetch(`${BASE_URL}/api/jobs`);
  const list = await listResponse.json();
  const summary = list.find((job) => job.id === created.jobId);

  assert.equal(details.urls.filter((item) => item.status === 'success').length, 1);
  assert.equal(details.urls.filter((item) => item.status === 'error').length, 2);
  assert.equal(summary.successCount, 1);
  assert.equal(summary.errorCount, 2);
});

test('DELETE /api/jobs/:id returns 404 for a missing job', async () => {
  const response = await fetch(
    `${BASE_URL}/api/jobs/00000000-0000-0000-0000-000000000000`,
    { method: 'DELETE' },
  );
  assert.equal(response.status, 404);
});

test('network error is stored as error', async () => {
  const created = await createJob(['http://127.0.0.1:1']);
  const details = await waitForJob(
    created.jobId,
    (job) => job.status === 'completed',
  );

  assert.equal(details.urls[0].status, 'error');
  assert.equal(typeof details.urls[0].error, 'string');
  assert.equal(details.status, 'completed');
});

test('does not run more than 5 HEAD requests at once', async () => {
  maxInFlight = 0;
  inFlight = 0;
  const urls = Array.from({ length: 12 }, (_, index) => url(`/load/${index}`));
  const created = await createJob(urls);
  await waitForJob(created.jobId, (job) => job.status === 'completed');

  assert.equal(maxInFlight <= 5, true);
  assert.equal(maxInFlight >= 2, true);
});

function url(path) {
  return `http://127.0.0.1:${mockPort}${path}`;
}

async function createJob(urls) {
  const response = await fetch(`${BASE_URL}/api/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ urls }),
  });
  assert.equal(response.status, 201);
  return response.json();
}

async function waitForHealth() {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    try {
      const response = await fetch(`${BASE_URL}/health`);
      if (response.ok) {
        return;
      }
    } catch {
      // server is still starting
    }
    await delay(250);
  }

  throw new Error('Backend did not start');
}

async function waitForJob(jobId, predicate) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const response = await fetch(`${BASE_URL}/api/jobs/${jobId}`);
    const job = await response.json();
    if (predicate(job)) {
      return job;
    }
    await delay(50);
  }

  throw new Error(`Timed out waiting for job ${jobId}`);
}
