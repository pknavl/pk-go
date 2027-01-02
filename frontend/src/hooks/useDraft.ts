import {
  discardDraft,
  editDraft,
  parseDraft,
  rawDraft,
  subscribeDrafts,
  viewDraft
} from "@pkgo/shared/drafts";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useSignedIn } from "../auth/AuthContext";

/**
 * A form's fields: what is saved, with whatever this person has typed over it. The typing is kept
 * until it is saved or discarded. `record` names the form and what it is about.
 */
export function useDraft<T extends object>(
  record: string,
  saved: T,
  /** False while the record is still loading, so that nothing is judged against a stand-in. */
  ready = true
) {
  const { me } = useSignedIn();
  const key = `${me.user.userId}:${record}`;
  const raw = useSyncExternalStore(subscribeDrafts, () => rawDraft(key));
  const draft = useMemo(() => parseDraft(raw), [raw]);
  const view = viewDraft(draft, saved);

  // Once the record says the same as what was typed, there is nothing to keep.
  const settled = ready
    ? Object.keys(draft?.changes ?? {}).filter((field) => !(field in view.changes))
    : [];
  useEffect(() => {
    if (settled.length > 0) {
      discardDraft(key, settled);
    }
  });

  return {
    ...view,
    set: (patch: Partial<T>) => editDraft(key, saved, patch),
    /** Only the named fields, or everything. */
    discard: (...fields: (keyof T & string)[]) =>
      discardDraft(key, fields.length > 0 ? fields : undefined)
  };
}

export type FormDraft = Pick<ReturnType<typeof useDraft>, "dirty" | "conflicts"> & {
  discard: () => void;
};
