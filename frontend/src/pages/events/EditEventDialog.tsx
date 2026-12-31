import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Description, Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Select } from "../../components/catalyst/select";
import { Text } from "../../components/catalyst/text";
import { Textarea } from "../../components/catalyst/textarea";
import { SlugHelp } from "../../components/SlugHelp";
import { FormDialog } from "../../components/ui";
import { VenueField } from "../../components/VenueField";
import { useAction } from "../../hooks/useAction";
import { EventRecord, patchEvent } from "../../lib/api";
import { dayKey, fromDateInput } from "../../lib/dates";
import { TimeSelect } from "../../components/TimeSelect";
import { label } from "../../lib/format";

const statuses: EventRecord["status"][] = [
  "draft",
  "planned",
  "in_progress",
  "completed",
  "cancelled"
];

export function EditEventDialog({
  event,
  onClose,
  onSaved
}: {
  event: EventRecord;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const [form, setForm] = useState({
    volumeNumber: event.volumeNumber?.toString() ?? "",
    slug: event.slug,
    name: event.name,
    date: dayKey(event.date),
    venueName: event.venueName === "TBD" ? "" : event.venueName,
    doorsTime: event.doorsTime ?? "",
    eventStartTime: event.eventStartTime ?? "",
    eventEndTime: event.eventEndTime ?? "",
    status: event.status,
    foodTruckInfo: event.foodTruckInfo ?? "",
    accessibilityNotesOverride: event.accessibilityNotesOverride ?? ""
  });
  const set = (change: Partial<typeof form>) => setForm((current) => ({ ...current, ...change }));

  async function submit() {
    const saved = await run(async () => {
      const { volumeNumber, date, venueName, ...fields } = form;
      await patchEvent({
        ...api,
        eventId: event.eventId,
        body: {
          ...fields,
          venueName: venueName || "TBD",
          volumeNumber: volumeNumber ? Number(volumeNumber) : null,
          isVolume: volumeNumber !== "",
          // Sent only when changed, so that the stored time of day survives other edits.
          date: date === dayKey(event.date) ? undefined : fromDateInput(date)
        }
      });
      await onSaved();
      return "Event saved";
    });

    if (saved) {
      onClose();
    }
  }

  const input = (key: "name", title: string) => (
    <Field>
      <Label>{title}</Label>
      <Input value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
    </Field>
  );

  const time = (key: "doorsTime" | "eventStartTime" | "eventEndTime", title: string) => (
    <Field>
      <Label>{title}</Label>
      <TimeSelect value={form[key]} onChange={(value) => set({ [key]: value })} />
    </Field>
  );

  return (
    <FormDialog
      open
      onClose={onClose}
      title="Edit event"
      submitLabel="Save Event"
      busy={busy}
      onSubmit={() => void submit()}
    >
      <Field>
        <Label>Volume number</Label>
        <Input
          type="number"
          min={1}
          value={form.volumeNumber}
          onChange={(e) => set({ volumeNumber: e.target.value })}
        />
      </Field>
      <Field>
        <div data-slot="label" className="flex items-center gap-2">
          <Label>Slug</Label>
          <SlugHelp />
        </div>
        <Input required value={form.slug} onChange={(e) => set({ slug: e.target.value })} />
      </Field>
      {event.programPublishedAt && form.slug !== event.slug ? (
        <Text>
          The program is published, so links to its current web address will stop working.
        </Text>
      ) : null}
      {input("name", "Name")}
      <Field>
        <Label>Date</Label>
        <Input
          type="date"
          required
          value={form.date}
          onChange={(e) => set({ date: e.target.value })}
        />
      </Field>
      {form.date !== dayKey(event.date) ? (
        <Text>Task due dates that follow the event date will move with it.</Text>
      ) : null}
      <VenueField
        emptyLabel="To be decided"
        value={form.venueName}
        onChange={(venueName) => set({ venueName })}
      />
      <div className="grid gap-6 sm:grid-cols-3">
        {time("doorsTime", "Doors")}
        {time("eventStartTime", "Start")}
        {time("eventEndTime", "End")}
      </div>
      <Field>
        <Label>Status</Label>
        <Select
          value={form.status}
          onChange={(e) => set({ status: e.target.value as EventRecord["status"] })}
        >
          {statuses.map((status) => (
            <option key={status} value={status}>
              {label(status)}
            </option>
          ))}
        </Select>
      </Field>
      {form.status === "cancelled" && event.status !== "cancelled" ? (
        <Text>Cancelling dismisses the event's open tasks.</Text>
      ) : null}
      <Field>
        <Label>Food truck</Label>
        <Description>Shown on the website.</Description>
        <Input
          value={form.foodTruckInfo}
          onChange={(e) => set({ foodTruckInfo: e.target.value })}
        />
      </Field>
      <Field>
        <Label>Accessibility notes</Label>
        <Description>Shown on the website.</Description>
        <Textarea
          value={form.accessibilityNotesOverride}
          onChange={(e) => set({ accessibilityNotesOverride: e.target.value })}
        />
      </Field>
    </FormDialog>
  );
}
