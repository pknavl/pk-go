import { useSignedIn } from "../auth/AuthContext";
import { useAction } from "../hooks/useAction";
import { useDraft } from "../hooks/useDraft";
import { createVenue, patchVenue, VenueRecord } from "../lib/api";
import { Field, Label } from "./catalyst/fieldset";
import { Text } from "./catalyst/text";
import { Input } from "./catalyst/input";
import { Textarea } from "./catalyst/textarea";
import { FormDialog } from "./ui";

/** Adds a venue, or edits the one given. Mount it to open it. */
export function VenueDialog({
  venue,
  onClose,
  onSaved
}: {
  venue?: VenueRecord;
  onClose: () => void;
  onSaved: (venue: VenueRecord) => void | Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const draft = useDraft(`venue/${venue?.venueId ?? "new"}`, {
    name: venue?.name ?? "",
    address: venue?.address ?? "",
    websiteUrl: venue?.websiteUrl ?? "",
    notes: venue?.notes ?? ""
  });
  const { values: form, set } = draft;

  async function submit() {
    const saved = await run(async () => {
      const response = venue
        ? await patchVenue({ ...api, venueId: venue.venueId, body: form })
        : await createVenue({ ...api, body: form });
      await onSaved(response.venue);
      return venue ? "Venue saved" : "Venue added";
    });

    if (saved) {
      draft.discard();
      onClose();
    }
  }

  return (
    <FormDialog
      open
      onClose={onClose}
      title={venue ? "Edit venue" : "New venue"}
      submitLabel="Save Venue"
      busy={busy}
      onSubmit={() => void submit()}
      draft={draft}
      labels={{ name: "Venue name", address: "Address", websiteUrl: "Website", notes: "Notes" }}
    >
      {venue ? <Text>A new name shows on every event held here, past ones too.</Text> : null}
      <Field>
        <Label>Venue name</Label>
        <Input required value={form.name} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field>
        <Label>Address</Label>
        <Input value={form.address} onChange={(e) => set({ address: e.target.value })} />
      </Field>
      <Field>
        <Label>Website</Label>
        <Input
          type="url"
          placeholder="https://"
          value={form.websiteUrl}
          onChange={(e) => set({ websiteUrl: e.target.value })}
        />
      </Field>
      <Field>
        <Label>Notes</Label>
        <Textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} />
      </Field>
    </FormDialog>
  );
}
