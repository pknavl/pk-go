export function nowIso(): string {
  return new Date().toISOString();
}

export function addDays(isoDateLike: string, days: number): string {
  const date = new Date(isoDateLike);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString();
}

export function isoDateSortValue(value: string | null | undefined, fallbackId: string): string {
  return `${value ?? "9999-12-31T23:59:59.999Z"}#${fallbackId}`;
}
