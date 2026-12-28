import { faLocationDot, faPlus, faTicket } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField } from "../../components/catalyst/checkbox";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../../components/catalyst/table";
import { EmptyState, FormDialog, Icon, Loaded, PageHeader, StatusBadge } from "../../components/ui";
import { VenueField } from "../../components/VenueField";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { createEvent, listEvents } from "../../lib/api";
import { formatDate, fromDateInput } from "../../lib/dates";

const emptyEvent = {
  slug: "",
  name: "",
  date: "",
  venueName: "",
  isVolume: true,
  volumeNumber: ""
};

export default function EventsPage() {
  const { api } = useSignedIn();
  const resource = useResource(() => listEvents(api));
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyEvent);
  const set = (change: Partial<typeof emptyEvent>) =>
    setForm((current) => ({ ...current, ...change }));

  async function submit() {
    let eventId = "";
    const created = await run(async () => {
      const response = await createEvent({
        ...api,
        body: {
          slug: form.slug,
          name: form.name || undefined,
          date: fromDateInput(form.date),
          venueName: form.venueName || "TBD",
          isVolume: form.isVolume,
          volumeNumber: form.volumeNumber ? Number(form.volumeNumber) : undefined,
          status: "planned"
        }
      });
      eventId = response.event?.eventId ?? "";
      return "Event created";
    });

    if (created) {
      setForm(emptyEvent);
      setCreating(false);
      if (eventId) {
        void navigate(`/events/${eventId}`);
      } else {
        await resource.reload();
      }
    }
  }

  return (
    <>
      <PageHeader title="Events">
        <Button outline href="/events/venues">
          <Icon icon={faLocationDot} />
          Venues
        </Button>
        <Button onClick={() => setCreating(true)}>
          <Icon icon={faPlus} />
          New event
        </Button>
      </PageHeader>

      <Loaded resource={resource}>
        {({ events }) =>
          events.length === 0 ? (
            <EmptyState icon={faTicket}>No events yet. Create the first one.</EmptyState>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Name</TableHeader>
                  <TableHeader>Date</TableHeader>
                  <TableHeader>Venue</TableHeader>
                  <TableHeader>Slug</TableHeader>
                  <TableHeader>Status</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {[...events]
                  .sort((left, right) => right.date.localeCompare(left.date))
                  .map((event) => (
                    <TableRow
                      key={event.eventId}
                      href={`/events/${event.eventId}`}
                      title={event.name}
                    >
                      <TableCell className="font-medium">{event.name}</TableCell>
                      <TableCell>{formatDate(event.date)}</TableCell>
                      <TableCell>{event.venueName}</TableCell>
                      <TableCell className="text-zinc-500">{event.slug}</TableCell>
                      <TableCell>
                        <StatusBadge status={event.status} />
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          )
        }
      </Loaded>

      <FormDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New event"
        submitLabel="Create Event"
        busy={busy}
        onSubmit={() => void submit()}
      >
        <Field>
          <Label>Slug</Label>
          <Input required value={form.slug} onChange={(e) => set({ slug: e.target.value })} />
        </Field>
        <Field>
          <Label>Name</Label>
          <Input value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field>
          <Label>Date</Label>
          <Input
            type="date"
            required
            value={form.date}
            onChange={(e) => set({ date: e.target.value })}
          />
        </Field>
        <VenueField
          emptyLabel="To be decided"
          value={form.venueName}
          onChange={(venueName) => set({ venueName })}
        />
        <Field>
          <Label>Volume number</Label>
          <Input
            type="number"
            min={1}
            value={form.volumeNumber}
            onChange={(e) => set({ volumeNumber: e.target.value })}
          />
        </Field>
        <CheckboxField>
          <Checkbox checked={form.isVolume} onChange={(isVolume) => set({ isVolume })} />
          <Label>Numbered volume</Label>
        </CheckboxField>
      </FormDialog>
    </>
  );
}
