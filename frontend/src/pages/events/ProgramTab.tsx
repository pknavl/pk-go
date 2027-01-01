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
  const { eventId, dashboard, reload, drafts } = useEventContext();
  const { event } = dashboard;
  const { busy, run } = useAction();
  const draft = drafts.of("program");
  const saved = {
    publicDescription: event.publicDescription ?? "",
    ticketUrl: event.ticketUrl ?? ""
  };
  const form = { ...saved, ...draft.changes };
  const set = (change: Partial<typeof saved>) => draft.change(saved, change);

  /** What has been typed goes along, so that what is published is what is on screen. */
  const save = (body: Record<string, unknown>, message: string) =>
    void run(async () => {
      await patchEvent({ ...api, eventId, body });
      await reload();
      if (body.programPublished !== false) {
        draft.discard();
      }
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
          save(draft.changes, "Program details saved");
        }}
      >
        <FieldGroup>
          <Field>
            <Label>Public Description</Label>
            <Textarea
              rows={4}
              value={form.publicDescription}
              onChange={(e) => set({ publicDescription: e.target.value })}
            />
          </Field>
          <Field>
            <Label>Ticket URL</Label>
            <Input value={form.ticketUrl} onChange={(e) => set({ ticketUrl: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !draft.dirty}>
              Save Program Details
            </Button>
            {draft.dirty ? (
              <Button outline disabled={busy} onClick={draft.discard}>
                Discard changes
              </Button>
            ) : null}
            <Button
              outline
              disabled={busy}
              onClick={() =>
                save(
                  event.programPublishedAt
                    ? { programPublished: false }
                    : { ...draft.changes, programPublished: true },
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
