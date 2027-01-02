import { badRequest } from "./app-error";

export function requireString(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be a string`);
  }

  const trimmed = value.trim();
  if (trimmed.length === 0) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' is required`);
  }

  return trimmed;
}

export function optionalString(value: unknown, field: string): string | undefined {
  if (value == null) {
    return undefined;
  }

  if (typeof value !== "string") {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be a string`);
  }

  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function optionalWebUrl(value: unknown, field: string): string | undefined {
  const text = optionalString(value, field);
  if (text && !(/^https?:\/\//i.test(text) && URL.canParse(text))) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be an http or https address`);
  }

  return text;
}

export function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value == null) {
    return undefined;
  }

  if (typeof value !== "boolean") {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be a boolean`);
  }

  return value;
}

export function optionalArrayOfStrings(value: unknown, field: string): string[] | undefined {
  if (value == null) {
    return undefined;
  }

  if (!Array.isArray(value) || value.some((entry) => typeof entry !== "string")) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be an array of strings`);
  }

  return value.map((entry) => entry.trim()).filter((entry) => entry.length > 0);
}

export function optionalRecord(value: unknown, field: string): Record<string, unknown> | undefined {
  if (value == null) {
    return undefined;
  }

  if (typeof value !== "object" || Array.isArray(value)) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be an object`);
  }

  return value as Record<string, unknown>;
}

export function assertEnumValue<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[]
): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    throw badRequest("VALIDATION_FAILED", `Field '${field}' must be one of: ${allowed.join(", ")}`);
  }

  return value as T;
}
