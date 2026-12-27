import { badRequest } from "../../shared/app-error";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

export function requireEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw badRequest("VALIDATION_FAILED", "Enter a valid email address");
  }

  return email;
}

/** A North American number as E.164, which SMS delivery needs. +1 is assumed. */
export function normalizePhone(value: string): string | undefined {
  const typed = value.trim();
  if (/[^\d\s().+\-/]/.test(typed)) {
    return undefined;
  }

  const digits = typed.replace(/\D/g, "");
  if (typed.startsWith("+") && !(digits.length === 11 && digits.startsWith("1"))) {
    return undefined;
  }

  const national = /^1?([2-9]\d{2}[2-9]\d{6})$/.exec(digits)?.[1];
  return national ? `+1${national}` : undefined;
}

export function requirePhone(value: string): string {
  const phone = normalizePhone(value);
  if (!phone) {
    throw badRequest("VALIDATION_FAILED", "Enter a 10-digit phone number");
  }

  return phone;
}
