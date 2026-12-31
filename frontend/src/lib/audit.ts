import type { AuditEntry } from "./api";
import { label } from "./format";

export interface AuditChange {
  path: string;
  before?: unknown;
  after?: unknown;
  changed: boolean;
}

export interface AuditView {
  /**
   * "changes" compares the record before and after; "details" is a note of what was done,
   * such as the outcome of an invitation; "record" is one that was created or deleted.
   */
  kind: "changes" | "details" | "record";
  fields: AuditChange[];
}

/** Every change moves it, so saying so says nothing. */
const BOOKKEEPING = new Set(["updatedAt"]);

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

/** Nested settings as one entry each: { a: { b: 1 } } -> { "a.b": 1 }. */
function flatten(value: unknown, prefix = ""): Fields {
  if (!isFields(value)) {
    return prefix ? { [prefix]: value } : {};
  }

  return Object.entries(value).reduce<Fields>(
    (all, [key, inner]) => Object.assign(all, flatten(inner, prefix ? `${prefix}.${key}` : key)),
    {}
  );
}

export function auditView({ before, after }: AuditEntry): AuditView {
  const was = flatten(before);
  const is = flatten(after);
  const paths = [...new Set([...Object.keys(was), ...Object.keys(is)])];

  if (!isFields(before) || !isFields(after)) {
    const only = isFields(after) ? is : was;
    return {
      kind: "record",
      fields: Object.keys(only).map((path) => ({
        path,
        before: was[path],
        after: is[path],
        changed: true
      }))
    };
  }

  // A new state of the record shares most of its fields; a note about an action does not.
  const keys = Object.keys(before);
  if (keys.filter((key) => key in after).length < keys.length / 2) {
    return {
      kind: "details",
      fields: Object.keys(is).map((path) => ({ path, after: is[path], changed: true }))
    };
  }

  return {
    kind: "changes",
    fields: paths.map((path) => ({
      path,
      before: was[path],
      after: is[path],
      changed: !BOOKKEEPING.has(path) && JSON.stringify(was[path]) !== JSON.stringify(is[path])
    }))
  };
}

/** "socialLinks.instagram" -> "Social links › Instagram" */
export function fieldLabel(path: string): string {
  return path
    .split(".")
    .map((part) => label(part.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase()))
    .join(" › ");
}
