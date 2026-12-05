import type { ApiError } from "@square/shared";
export class ClientApiError extends Error {
  code: string;
  field?: string;
  constructor(
    err: ApiError,
    readonly status?: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(err.message);
    this.code = err.code;
    this.field = err.field;
  }
}

export function shouldRetryApiQuery(failureCount: number, error: unknown): boolean {
  return (
    error instanceof ClientApiError &&
    error.status !== undefined &&
    error.status >= 500 &&
    error.status < 600 &&
    failureCount < 1
  );
}
