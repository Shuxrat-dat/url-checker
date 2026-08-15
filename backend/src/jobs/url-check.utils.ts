export type UrlCheckOutcome = 'success' | 'error';

export function randomDelayMs(maxDelayMs: number): number {
  if (maxDelayMs <= 0) {
    return 0;
  }

  return Math.floor(Math.random() * (maxDelayMs + 1));
}

export function waitBeforeSave(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const timeoutId = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timeoutId);
        resolve();
      },
      { once: true },
    );
  });
}

export function resultFromHttpStatus(httpStatus: number): {
  status: UrlCheckOutcome;
  error: string | null;
} {
  if (httpStatus >= 200 && httpStatus < 300) {
    return { status: 'success', error: null };
  }

  return {
    status: 'error',
    error: httpErrorMessage(httpStatus),
  };
}

export function httpErrorMessage(httpStatus: number): string {
  if (httpStatus >= 300 && httpStatus < 400) {
    return `Ошибка перенаправления (HTTP ${httpStatus})`;
  }

  if (httpStatus === 404) {
    return 'Ресурс не найден (HTTP 404)';
  }

  if (httpStatus >= 400 && httpStatus < 500) {
    return `Ошибка клиента (HTTP ${httpStatus})`;
  }

  return `Ошибка сервера (HTTP ${httpStatus})`;
}

export function isAbortError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name: string }).name === 'AbortError'
  );
}

export function toNetworkErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message && err.message !== 'fetch failed') {
    return err.message;
  }

  return 'Ошибка сети';
}
