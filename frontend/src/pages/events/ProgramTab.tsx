import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, FieldGroup, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Textarea } from "../../components/catalyst/textarea";
import { Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { patchEvent } from "../../lib/api";
import { formatDateTime } from "../../lib/dates";
import { useEventContext } from "./context";

export default function ProgramTab() {
  const { api } = useSignedIn();
  const { eventId, dashboard, reload } = useEventContext();
  const { event } = dashboard;
  const { busy, run } = useAction();
  const [draft, setDraft] = useState({
    publicDescription: event.publicDescription ?? "",
    ticketUrl: event.ticketUrl ?? ""
  });
  const set = (change: Partial<typeof draft>) => setDraft((current) => ({ ...current, ...change }));

  const save = (body: Record<string, unknown>, message: string) =>
    void run(async () => {
      await patchEvent({ ...api, eventId, body });
      await reload();
      return message;
    });

  return (
    <Panel
      title="Event program"
      description={`Controls what appears for this event on the website. ${
        event.programPublishedAt
          ? `Published ${formatDateTime(event.programPublishedAt)}.`
          : "Not published yet."
      }`}
    >
      <form
        onSubmit={(submitted) => {
          submitted.preventDefault();
          save(
            {
              publicDescription: draft.publicDescription || undefined,
              ticketUrl: draft.ticketUrl || undefined
            },
            "Program details saved"
          );
        }}
      >
        <FieldGroup>
          <Field>
            <Label>Public Description</Label>
            <Textarea
              rows={4}
              value={draft.publicDescription}
              onChange={(e) => set({ publicDescription: e.target.value })}
            />
          </Field>
          <Field>
            <Label>Ticket URL</Label>
            <Input value={draft.ticketUrl} onChange={(e) => set({ ticketUrl: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              Save Program Details
            </Button>
            <Button
              outline
              disabled={busy}
              onClick={() =>
                save(
                  { programPublished: !event.programPublishedAt },
                  event.programPublishedAt ? "Program unpublished" : "Program published to website"
                )
              }
            >
              {event.programPublishedAt ? "Unpublish Program" : "Publish Program"}
            </Button>
          </div>
        </FieldGroup>
      </form>
    </Panel>
  );
}
