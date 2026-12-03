/**
 * Structured application error with a stable machine-readable code and an HTTP
 * status. The server maps these to JSON responses so clients can react to
 * specific failures (dangling reference, clarification required, ...).
 */
export class AppError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status = 422, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
