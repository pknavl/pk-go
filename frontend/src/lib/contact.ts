// The API applies the same rules; these give an answer before anything is sent.

export function isEmail(value: string): boolean {
  const email = value.trim();
  return email.length <= 254 && /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email);
}

/** The ten digits of a North American number, however it was typed. +1 is assumed. */
function nationalDigits(value: string): string | undefined {
  const typed = value.trim();
  if (/[^\d\s().+\-/]/.test(typed)) {
    return undefined;
  }

  const digits = typed.replace(/\D/g, "");
  if (typed.startsWith("+") && !(digits.length === 11 && digits.startsWith("1"))) {
    return undefined;
  }

  return /^1?([2-9]\d{2}[2-9]\d{6})$/.exec(digits)?.[1];
}

export function isPhone(value: string): boolean {
  return nationalDigits(value) !== undefined;
}

/** As 828-555-0123. Anything that isn't a North American number is left as it is. */
export function formatPhone(value: string): string {
  const digits = nationalDigits(value);
  return digits ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}` : value;
}
