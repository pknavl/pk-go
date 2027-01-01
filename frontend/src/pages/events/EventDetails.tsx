import { useSignedIn } from "../../auth/AuthContext";
import { CollaboratorsField, toCollaborators } from "../../components/CollaboratorsField";
import { Button } from "../../components/catalyst/button";
import { Description, Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Select } from "../../components/catalyst/select";
import { Text } from "../../components/catalyst/text";
import { Textarea } from "../../components/catalyst/textarea";
import { SlugHelp } from "../../components/SlugHelp";
import { TimeSelect } from "../../components/TimeSelect";
import { Panel } from "../../components/ui";
import { VenueField } from "../../components/VenueField";
import { useAction } from "../../hooks/useAction";
import { EventRecord, patchEvent } from "../../lib/api";
import { dayKey, formatDate, formatTime, fromDateInput, hasPassed } from "../../lib/dates";
import { label } from "../../lib/format";
import { DraftNotice } from "../../components/DraftNotice";
import { useDraft } from "../../hooks/useDraft";
import { eventDraft } from "./drafts";
import { useVenueName } from "../../hooks/useVenueName";

const statuses: EventRecord["status"][] = [
  "draft",
  "planned",
  "in_progress",
  "completed",
  "cancelled"
];

const formOf = (event: EventRecord) => ({
  volumeNumber: event.volumeNumber?.toString() ?? "",
  slug: event.slug,
  name: event.name,
  date: dayKey(event.date),
  venueName: event.venueName === "TBD" ? "" : event.venueName,
  collaborators: event.collaborators?.join(", ") ?? "",
  doorsTime: event.doorsTime ?? "",
  eventStartTime: event.eventStartTime ?? "",
  eventEndTime: event.eventEndTime ?? "",
  status: event.status,
  foodTruckInfo: event.foodTruckInfo ?? "",
  accessibilityNotesOverride: event.accessibilityNotesOverride ?? ""
});

type Form = ReturnType<typeof formOf>;
type Changes = Partial<Form>;

const labels = {
  volumeNumber: "Volume number",
  slug: "Slug",
  name: "Name",
  date: "Date",
  venueName: "Venue",
  collaborators: "Collaborators",
  doorsTime: "Doors",
  eventStartTime: "Start",
  eventEndTime: "End",
  status: "Status",
  foodTruckInfo: "Food truck",
  accessibilityNotesOverride: "Accessibility notes"
};

const times = [
  ["doorsTime", "Doors"],
  ["eventStartTime", "Start"],
  ["eventEndTime", "End"]
] as const;

/** The event's own facts: read, or edited in place. */
export function EventDetails({
  event,
  editing,
  onSaved,
  onDone
}: {
  event: EventRecord;
  editing: boolean;
  onSaved: () => Promise<void>;
  /** Called after saving or cancelling. */
  onDone: () => void;
}) {
  const { api } = useSignedIn();
  const { busy, run } = useAction();
  const venueName = useVenueName();
  const draft = useDraft<Form>(eventDraft(event.eventId, "details"), formOf(event));

  if (!editing) {
    const facts = [
      ["Volume", event.volumeNumber],
      ["Name", event.name],
      ["Web address", event.slug],
      ["Date", formatDate(event.date)],
      ["Venue", event.venueName === "TBD" ? "To be decided" : venueName(event.venueName)],
      ["Collaborators", event.collaborators?.join(", ")],
      ...times.map(([key, title]) => [title, event[key] ? formatTime(event[key]) : ""]),
      ["Status", label(event.status)],
      ["Food truck", event.foodTruckInfo],
      ["Accessibility notes", event.accessibilityNotesOverride]
    ] as const;

    return (
      <Panel title="Event details">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          {facts.map(([title, value]) => (
            <div key={title}>
              <dt className="text-sm text-zinc-500">{title}</dt>
              <dd className="text-sm font-medium whitespace-pre-line">{value || "—"}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    );
  }

  const typed: Changes = draft.changes;
  const form = draft.values;
  const set = draft.set;
  // A past event stays in edit mode until it is locked, so there is only typing to throw away.
  const past = hasPassed(event);

  const submit = () =>
    void run(async () => {
      const { volumeNumber, date, venueName, collaborators, ...fields } = typed;
      await patchEvent({
        ...api,
        eventId: event.eventId,
        body: {
          ...fields,
          ...(venueName === undefined ? {} : { venueName: venueName || "TBD" }),
          ...(collaborators === undefined ? {} : { collaborators: toCollaborators(collaborators) }),
          ...(volumeNumber === undefined
            ? {}
            : {
                volumeNumber: volumeNumber ? Number(volumeNumber) : null,
                isVolume: volumeNumber !== ""
              }),
          // Sent only when changed, so that the stored time of day survives other edits.
          ...(date === undefined ? {} : { date: fromDateInput(date) })
        }
      });
      await onSaved();
      draft.discard();
      onDone();
      return "Event saved";
    });

  return (
    <Panel title="Event details">
      <form
        aria-label="Event details"
        onSubmit={(submitted) => {
          submitted.preventDefault();
          submit();
        }}
      >
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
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
            <Label>Name</Label>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Field>
            <div data-slot="label" className="flex items-center gap-2">
              <Label>Slug</Label>
              <SlugHelp />
            </div>
            <Input required value={form.slug} onChange={(e) => set({ slug: e.target.value })} />
            {event.programPublishedAt && form.slug !== event.slug ? (
              <Text>
                The program is published, so links to its current web address will stop working.
              </Text>
            ) : null}
          </Field>
          <Field>
            <Label>Date</Label>
            <Input
              type="date"
              required
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
            />
            {form.date !== dayKey(event.date) ? (
              <Text>Task due dates that follow the event date will move with it.</Text>
            ) : null}
          </Field>
          <VenueField
            emptyLabel="To be decided"
            value={form.venueName}
            onChange={(venueName) => set({ venueName })}
          />
          <CollaboratorsField
            value={form.collaborators}
            onChange={(collaborators) => set({ collaborators })}
          />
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
            {form.status === "cancelled" && event.status !== "cancelled" ? (
              <Text>Cancelling dismisses the event's open tasks.</Text>
            ) : null}
          </Field>
          {times.map(([key, title]) => (
            <Field key={key}>
              <Label>{title}</Label>
              <TimeSelect value={form[key]} onChange={(value) => set({ [key]: value })} />
            </Field>
          ))}
          <Field>
            <Label>Food truck</Label>
            <Description>Shown on the website.</Description>
            <Input
              value={form.foodTruckInfo}
              onChange={(e) => set({ foodTruckInfo: e.target.value })}
            />
          </Field>
          <Field className="sm:col-span-2">
            <Label>Accessibility notes</Label>
            <Description>Shown on the website.</Description>
            <Textarea
              value={form.accessibilityNotesOverride}
              onChange={(e) => set({ accessibilityNotesOverride: e.target.value })}
            />
          </Field>
        </div>
        <div className="mt-6">
          {event.programPublishedAt ? (
            <Text>The program is published, so saving updates the public page.</Text>
          ) : null}
          <DraftNotice draft={draft} labels={labels} />
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button type="submit" disabled={busy || !draft.dirty}>
            Save changes
          </Button>
          <Button
            outline
            disabled={busy || (past && !draft.dirty)}
            onClick={() => {
              draft.discard();
              onDone();
            }}
          >
            {past ? "Discard changes" : "Cancel"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
