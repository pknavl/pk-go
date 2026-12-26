/** "rehearsal_1" -> "Rehearsal 1" */
export function label(value: string): string {
  const text = value.replaceAll("_", " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function compactJson(value: unknown): string {
  if (value == null) {
    return "—";
  }

  const text = JSON.stringify(value);
  return text.length > 120 ? `${text.slice(0, 117)}...` : text;
}

export function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : String(value);
}

export function isWebUrl(value: string | undefined): value is string {
  return /^https?:\/\//i.test(value ?? "");
}
