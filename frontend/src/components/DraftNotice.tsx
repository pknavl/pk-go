import type { FormDraft } from "../hooks/useDraft";
import { Text } from "./catalyst/text";
import { RowButton } from "./ui";

/**
 * Says when what was typed over has since changed elsewhere and, where the form has no discard
 * button of its own, offers one.
 */
export function DraftNotice({
  draft,
  labels,
  discard = false
}: {
  draft: Pick<FormDraft, "dirty" | "discard"> & { conflicts: string[] };
  /** What the fields are called. */
  labels?: Record<string, string>;
  discard?: boolean;
}) {
  if (!draft.dirty) {
    return null;
  }

  const names = [...new Set(draft.conflicts.map((field) => labels?.[field] ?? ""))].filter(Boolean);
  if (draft.conflicts.length === 0 && !discard) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {draft.conflicts.length > 0 ? (
        <Text role="alert">
          Changed elsewhere since you started{names.length > 0 ? `: ${names.join(", ")}` : ""}.
          Saving keeps yours.
        </Text>
      ) : null}
      {discard ? <RowButton onClick={() => draft.discard()}>Discard draft</RowButton> : null}
    </div>
  );
}
