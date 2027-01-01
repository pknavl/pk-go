import { faLocationDot, faPlus, faTicket } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useAuth, useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField } from "../../components/catalyst/checkbox";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Table, TableBody, TableCell, TableHead, TableRow } from "../../components/catalyst/table";
import {
  EmptyState,
  FormDialog,
  Icon,
  Loaded,
  PageHeader,
  Sort,
  SortHeader,
  StatusBadge
} from "../../components/ui";
import { CollaboratorsField, toCollaborators } from "../../components/CollaboratorsField";
import { SlugHelp } from "../../components/SlugHelp";
import { VenueField } from "../../components/VenueField";
import { useAction } from "../../hooks/useAction";
import { useDraft } from "../../hooks/useDraft";
import { useResource } from "../../hooks/useResource";
import { createEvent, EventRecord, listEvents, patchMe } from "../../lib/api";
import { dayKey, formatDate, fromDateInput, localDayKey } from "../../lib/dates";
import { label } from "../../lib/format";
import { useVenueName } from "../../hooks/useVenueName";

const emptyEvent = {
  volumeNumber: "",
  slug: "",
  name: "",
  date: "",
  venueName: "",
  collaborators: ""
};

// As the API's `volumeSlug` writes it.
const slugFor = (volume: string) => (volume ? `v${volume.padStart(2, "0")}` : "");
const nameFor = (volume: string) => (volume ? `PechaKucha Night Asheville vol ${volume}` : "");

const columns = [
  { key: "name", title: "Name" },
  { key: "date", title: "Date" },
  { key: "venueName", title: "Venue" },
  { key: "slug", title: "Slug" },
  { key: "status", title: "Status" }
] as const;

type Column = (typeof columns)[number]["key"];

function sortEvents(events: EventRecord[], { key, direction }: Sort<Column>): EventRecord[] {
  const text = (event: EventRecord) => (key === "status" ? label(event.status) : event[key]);
  const sign = direction === "asc" ? 1 : -1;
  return [...events].sort(
    (left, right) => sign * text(left).localeCompare(text(right), undefined, { numeric: true })
  );
}

export default function EventsPage() {
  const { me, api } = useSignedIn();
  const venueName = useVenueName();
  const { refreshMe } = useAuth();
  const resource = useResource(() => listEvents(api), "", { live: ["events"] });
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const [creating, setCreating] = useState(false);
  const draft = useDraft("event/new", emptyEvent);
  const form = draft.values;
  // Kept in the address, so that the view survives opening an event and going back.
  const [params, setParams] = useSearchParams();
  // Kept with their other display preferences, so that it follows them.
  const [choosing, setChoosing] = useState<boolean>();
  const hidePast = choosing ?? me.user.appearance?.hidePastEvents ?? false;
  const preference = useAction();

  /** Shows the choice at once, and puts the old one back if it cannot be saved. */
  const setHidePast = (hidePastEvents: boolean) => {
    setChoosing(hidePastEvents);
    void preference
      .run(async () => {
        await patchMe({ ...api, body: { appearance: { hidePastEvents } } });
        await refreshMe();
      })
      .then(() => setChoosing(undefined));
  };
  const sort: Sort<Column> = {
    key: columns.find((column) => column.key === params.get("sort"))?.key ?? "date",
    direction: params.get("dir") === "asc" ? "asc" : "desc"
  };
  const set = draft.set;

  function setView(change: Record<string, string>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        for (const [name, value] of Object.entries(change)) {
          if (value) {
            next.set(name, value);
          } else {
            next.delete(name);
          }
        }
        return next;
      },
      { replace: true }
    );
  }

  // Slug and name follow the volume number until they are typed over.
  function setVolume(volumeNumber: string) {
    set({
      volumeNumber,
      slug: form.slug === slugFor(form.volumeNumber) ? slugFor(volumeNumber) : form.slug,
      name: form.name === nameFor(form.volumeNumber) ? nameFor(volumeNumber) : form.name
    });
  }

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
          collaborators: toCollaborators(form.collaborators),
          isVolume: form.volumeNumber !== "",
          volumeNumber: form.volumeNumber ? Number(form.volumeNumber) : undefined,
          status: "planned"
        }
      });
      eventId = response.event?.eventId ?? "";
      return "Event created";
    });

    if (created) {
      draft.discard();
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
        {({ events }) => {
          if (events.length === 0) {
            return <EmptyState icon={faTicket}>No events yet. Create the first one.</EmptyState>;
          }

          const today = localDayKey(new Date());
          const shown = sortEvents(
            hidePast ? events.filter((event) => dayKey(event.date) >= today) : events,
            sort
          );

          return (
            <>
              <CheckboxField className="mb-4">
                <Checkbox checked={hidePast} disabled={preference.busy} onChange={setHidePast} />
                <Label>Hide past events</Label>
              </CheckboxField>
              {shown.length === 0 ? (
                <EmptyState icon={faTicket}>No upcoming events.</EmptyState>
              ) : (
                <Table>
                  <TableHead>
                    <TableRow>
                      {columns.map((column) => (
                        <SortHeader
                          key={column.key}
                          column={column.key}
                          sort={sort}
                          onSort={(next) => setView({ sort: next.key, dir: next.direction })}
                          after={column.key === "slug" ? <SlugHelp /> : undefined}
                        >
                          {column.title}
                        </SortHeader>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {shown.map((event) => (
                      <TableRow
                        key={event.eventId}
                        href={`/events/${event.eventId}`}
                        title={event.name}
                      >
                        <TableCell className="font-medium">{event.name}</TableCell>
                        <TableCell>{formatDate(event.date)}</TableCell>
                        <TableCell>{venueName(event.venueName)}</TableCell>
                        <TableCell className="text-zinc-500">{event.slug}</TableCell>
                        <TableCell>
                          <StatusBadge status={event.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </>
          );
        }}
      </Loaded>

      <FormDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New event"
        submitLabel="Create Event"
        busy={busy}
        onSubmit={() => void submit()}
        draft={draft}
      >
        <Field>
          <Label>Volume number</Label>
          <Input
            type="number"
            min={1}
            value={form.volumeNumber}
            onChange={(e) => setVolume(e.target.value)}
          />
        </Field>
        <Field>
          <div data-slot="label" className="flex items-center gap-2">
            <Label>Slug</Label>
            <SlugHelp />
          </div>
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
        <CollaboratorsField
          value={form.collaborators}
          onChange={(collaborators) => set({ collaborators })}
        />
      </FormDialog>
    </>
  );
}
