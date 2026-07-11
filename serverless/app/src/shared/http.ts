import type { APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { AppError } from "./app-error";

export function json(statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify(body)
  };
}

export function ok(body: unknown): APIGatewayProxyStructuredResultV2 {
  return json(200, body);
}

export function created(body: unknown): APIGatewayProxyStructuredResultV2 {
  return json(201, body);
}

export function noContent(): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode: 204,
    headers: {}
  };
}

export function errorResponse(error: unknown): APIGatewayProxyStructuredResultV2 {
  if (error instanceof AppError) {
    return json(error.statusCode, {
      error: {
        code: error.code,
        message: error.message,
        details: error.details
      }
    });
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "statusCode" in error &&
    "code" in error &&
    "message" in error
  ) {
    const candidate = error as {
      statusCode: number;
      code: string;
      message: string;
      details?: unknown;
    };

    return json(candidate.statusCode, {
      error: {
        code: candidate.code,
        message: candidate.message,
        details: candidate.details
      }
    });
  }

  const message = error instanceof Error ? error.message : String(error);

  return json(500, {
    error: {
      code: "INTERNAL_ERROR",
      message
    }
  });
}

export function parseJsonBody<T>(body: string | undefined | null): T {
  if (!body) {
    return {} as T;
  }

  return JSON.parse(body) as T;
}
