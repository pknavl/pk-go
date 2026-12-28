import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import { getMyRsvp, MyRsvp, putMyRsvp } from "../lib/api";
import { formatDateTime } from "../lib/dates";
import { label } from "../lib/format";
import { Field, Label } from "./catalyst/fieldset";
import { Input } from "./catalyst/input";
import { Select } from "./catalyst/select";
import { FormDialog, Loaded } from "./ui";

type Answers = Omit<MyRsvp, "sessions">;

/** Answers every upcoming session of an event at once. */
export function RsvpDialog({
  eventId,
  onClose,
  onSaved
}: {
  eventId: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const resource = useResource(() => getMyRsvp({ ...api, eventId }));
  const [changes, setChanges] = useState<Partial<Answers>>({});
  const saved = resource.data?.rsvp;
  const answers: Answers = {
    rsvpBySession: saved?.rsvpBySession ?? {},
    rsvpNotes: saved?.rsvpNotes ?? "",
    ...changes
  };
  const set = (change: Partial<Answers>) => setChanges((current) => ({ ...current, ...change }));

  async function submit() {
    const done = await run(async () => {
      await putMyRsvp({ ...api, eventId, body: answers });
      await onSaved();
      return "RSVP saved";
    });
    if (done) {
      onClose();
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title="RSVP"
      submitLabel="Save"
      busy={busy || !saved}
      onSubmit={() => void submit()}
    >
      <Loaded resource={resource}>
        {({ rsvp }) => (
          <div className="space-y-6">
            {rsvp.sessions.map((session) => (
              <Field key={session.sessionId}>
                <Label>{`${label(session.kind)} · ${formatDateTime(session.date)}`}</Label>
                <Select
                  value={answers.rsvpBySession[session.sessionId] ?? ""}
                  onChange={(e) =>
                    set({
                      rsvpBySession: {
                        ...answers.rsvpBySession,
                        [session.sessionId]: e.target.value
                      }
                    })
                  }
                >
                  <option value="">Select RSVP</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                  <option value="maybe">Maybe</option>
                </Select>
              </Field>
            ))}
            <Field>
              <Label>Notes (optional)</Label>
              <Input
                value={answers.rsvpNotes}
                onChange={(e) => set({ rsvpNotes: e.target.value })}
              />
            </Field>
          </div>
        )}
      </Loaded>
    </FormDialog>
  );
}
