import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Field, FieldGroup, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Textarea } from "../../components/catalyst/textarea";
import { FileField, Panel } from "../../components/ui";
import { useAction } from "../../hooks/useAction";
import { patchEvent } from "../../lib/api";
import { formatDateTime } from "../../lib/dates";
import { uploadPresenterAsset } from "../../lib/uploads";
import { useEventContext } from "./context";

export default function ProgramTab() {
  const { api } = useSignedIn();
  const { eventId, dashboard, reload } = useEventContext();
  const { event } = dashboard;
  const { busy, run } = useAction();
  const [draft, setDraft] = useState({
    publicDescription: event.publicDescription ?? "",
    ticketUrl: event.ticketUrl ?? "",
    posterImageUrl: event.posterImageUrl ?? ""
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
      title="Public program"
      description={`Controls what appears for this event on the public site. ${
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
              ticketUrl: draft.ticketUrl || undefined,
              posterImageUrl: draft.posterImageUrl || undefined
            },
            "Public program details saved"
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
          <div className="grid gap-6 sm:grid-cols-2">
            <Field>
              <Label>Ticket URL</Label>
              <Input value={draft.ticketUrl} onChange={(e) => set({ ticketUrl: e.target.value })} />
            </Field>
            <Field>
              <Label>Poster Image URL</Label>
              <Input
                value={draft.posterImageUrl}
                onChange={(e) => set({ posterImageUrl: e.target.value })}
              />
            </Field>
          </div>
          <FileField
            label="Upload Poster"
            accept="image/*"
            disabled={busy}
            onFile={(file) =>
              void run(async () => {
                const uploaded = await uploadPresenterAsset({
                  ...api,
                  eventId,
                  assetKind: "poster",
                  file
                });
                set({ posterImageUrl: uploaded.assetUrl });
                return "Poster uploaded; save program details to apply";
              })
            }
          />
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
                  event.programPublishedAt
                    ? "Program unpublished"
                    : "Program published to public site"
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
