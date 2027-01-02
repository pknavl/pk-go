import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, FieldGroup, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { BioEditor } from "../../components/BioEditor";
import { ProgramLink } from "../../components/ProgramLink";
import { Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { patchEvent } from "../../lib/api";
import { formatDateTime } from "../../lib/dates";
import { toEditorHtml } from "../../lib/sanitize";
import { DraftNotice } from "../../components/DraftNotice";
import { useDraft } from "../../hooks/useDraft";
import { useEventContext } from "./context";
import { eventDraft } from "./drafts";

export default function ProgramTab() {
  const { api } = useSignedIn();
  const { eventId, dashboard, reload, locked } = useEventContext();
  const { event } = dashboard;
  const { busy, run } = useAction();
  const draft = useDraft(eventDraft(eventId, "program"), {
    publicDescription: toEditorHtml(event.publicDescription ?? ""),
    ticketUrl: event.ticketUrl ?? ""
  });
  const { values: form, set } = draft;
  const published = Boolean(event.programPublishedAt);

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
          ? `Published ${formatDateTime(event.programPublishedAt)}. Saving updates the public page.`
          : "Not published yet."
      }`}
      actions={<ProgramLink event={event} />}
    >
      <form
        onSubmit={(submitted) => {
          submitted.preventDefault();
          save(draft.changes, "Program details saved");
        }}
      >
        <FieldGroup>
          <BioEditor
            label="Public Description"
            value={form.publicDescription}
            disabled={locked}
            // The editor writes an empty box as an empty paragraph.
            onChange={(html) => set({ publicDescription: html === "<p></p>" ? "" : html })}
          />
          <Field>
            <Label>Ticket URL</Label>
            <Input value={form.ticketUrl} onChange={(e) => set({ ticketUrl: e.target.value })} />
          </Field>
          <DraftNotice
            draft={draft}
            labels={{ publicDescription: "Public Description", ticketUrl: "Ticket URL" }}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || !draft.dirty}>
              {published ? "Save and Update Public Page" : "Save Program Details"}
            </Button>
            {draft.dirty ? (
              <Button outline disabled={busy} onClick={() => draft.discard()}>
                Discard changes
              </Button>
            ) : null}
            <Button
              outline
              disabled={busy}
              onClick={() =>
                save(
                  // Unpublishing leaves what has been typed as it is. Publishing takes it along
                  // in the one request, so that neither happens without the other.
                  published
                    ? { programPublished: false }
                    : { ...draft.changes, programPublished: true },
                  published ? "Program unpublished" : "Program published to website"
                )
              }
            >
              {published
                ? "Unpublish Program"
                : draft.dirty
                  ? "Save and Publish"
                  : "Publish Program"}
            </Button>
          </div>
        </FieldGroup>
      </form>
    </Panel>
  );
}
