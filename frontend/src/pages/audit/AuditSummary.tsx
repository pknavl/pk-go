import { Tip } from "../../components/Tip";
import type { AuditEntry } from "../../lib/api";
import { auditView, fieldLabel } from "../../lib/audit";
import { auditValue } from "./values";

const NAMED = 3;
const PREVIEWED = 6;

const clip = (text: string) => (text.length > 60 ? `${text.slice(0, 59)}…` : text);

/** What an entry did, in a line, with the values on hover, focus or tap. */
export function AuditSummary({ entry, names }: { entry: AuditEntry; names: Map<string, string> }) {
  const view = auditView(entry);
  const changed = view.fields.filter((field) => field.changed);
  if (changed.length === 0) {
    return <span className="text-zinc-500">No changes recorded</span>;
  }

  const more = changed.length - NAMED;
  const summary =
    view.kind === "record"
      ? `${changed.length} fields`
      : `${changed
          .slice(0, NAMED)
          .map((field) => fieldLabel(field.path))
          .join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
  // A deleted record only has what it was.
  const value = (field: (typeof changed)[number]) =>
    clip(auditValue(field.after === undefined ? field.before : field.after, names));

  return (
    <Tip
      label={summary}
      className="cursor-help text-left underline decoration-dotted underline-offset-4"
      content={
        <span className="block space-y-1">
          {changed.slice(0, PREVIEWED).map((field) => (
            <span key={field.path} className="block break-words">
              <strong>{fieldLabel(field.path)}:</strong>{" "}
              {view.kind === "changes"
                ? `${clip(auditValue(field.before, names))} → ${clip(auditValue(field.after, names))}`
                : value(field)}
            </span>
          ))}
          {changed.length > PREVIEWED ? (
            <span className="block">and {changed.length - PREVIEWED} more</span>
          ) : null}
        </span>
      }
    >
      {summary}
    </Tip>
  );
}
