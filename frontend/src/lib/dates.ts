// The API stores ISO timestamps. Older calendar dates, with no meaningful time of day, are at
// midnight UTC (expiry limits at the last millisecond of the day) and must be read back in UTC,
// otherwise they show as the previous day west of Greenwich.

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}(T((00|12):00:00(\.000)?|23:59:59\.999)Z)?$/;

const pad = (value: number) => String(value).padStart(2, "0");

export function isDateOnly(value: string): boolean {
  return DATE_ONLY.test(value);
}

export function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The YYYY-MM-DD on which a stored value falls, or "" when there is none. */
export function dayKey(value: string | undefined): string {
  if (!value) {
    return "";
  }

  if (isDateOnly(value)) {
    return value.slice(0, 10);
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : localDayKey(date);
}

export function formatDate(value: string | undefined): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: isDateOnly(value) ? "UTC" : undefined
  });
}

export function formatDateTime(value: string | undefined): string {
  if (!value || isDateOnly(value)) {
    return formatDate(value);
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Value of a date picker -> stored value. Noon UTC, because code that formats it in local time,
 * such as the public website, then still shows the chosen day.
 */
export function fromDateInput(value: string): string {
  return value ? `${value}T12:00:00.000Z` : "";
}

/** The due date for a task snoozed by some days from today. */
export function snoozedDueDate(days: number, today = localDayKey(new Date())) {
  const date = new Date(fromDateInput(today));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

/** Like fromDateInput, for limits that include the whole of the chosen day. */
export function fromExpiryInput(value: string): string {
  return value ? `${value}T23:59:59.999Z` : "";
}

/** Stored value -> value of a datetime-local picker, in the user's time zone. */
export function toDateTimeInput(value: string | undefined): string {
  if (!value) {
    return "";
  }

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : `${localDayKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeInput(value: string): string {
  if (!value) {
    return "";
  }

  const stored = new Date(value).toISOString();
  // A real time can land on one that marks a date without a time (7pm EST is midnight UTC).
  return isDateOnly(stored) ? stored.replace(".000Z", ".001Z") : stored;
}
