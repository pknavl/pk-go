export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(input: { statusCode: number; code: string; message: string; details?: unknown }) {
    super(input.message);
    this.name = "AppError";
    this.statusCode = input.statusCode;
    this.code = input.code;
    this.details = input.details;
  }
}

export function badRequest(code: string, message: string, details?: unknown): AppError {
  return new AppError({ statusCode: 400, code, message, details });
}

export function unauthorized(code: string, message: string): AppError {
  return new AppError({ statusCode: 401, code, message });
}

export function forbidden(code: string, message: string): AppError {
  return new AppError({ statusCode: 403, code, message });
}

export function notFound(code: string, message: string): AppError {
  return new AppError({ statusCode: 404, code, message });
}

export function conflict(code: string, message: string): AppError {
  return new AppError({ statusCode: 409, code, message });
}
