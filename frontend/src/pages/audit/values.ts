import { formatDateTime } from "../../lib/dates";

/** A recorded value for reading: names for IDs, and dates and yes/no as written elsewhere. */
export function auditValue(value: unknown, names: Map<string, string>): string {
  if (value === undefined || value === null || value === "") {
    return "—";
  }
  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(value)) {
      return formatDateTime(value);
    }
    return names.get(value) ?? value;
  }
  if (Array.isArray(value)) {
    return value.length === 0 ? "None" : value.map((entry) => auditValue(entry, names)).join(", ");
  }
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}
