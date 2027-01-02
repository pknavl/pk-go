import { faChevronLeft, faLocationDot, faPlus } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Link } from "../../components/catalyst/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../../components/catalyst/table";
import { Text } from "../../components/catalyst/text";
import { EmptyState, FormDialog, Icon, Loaded, PageHeader, RowButton } from "../../components/ui";
import { VenueDialog } from "../../components/VenueDialog";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import { deleteVenue, listVenues, VenueRecord } from "../../lib/api";
import { venueLink } from "../../lib/venues";

export default function VenuesPage() {
  const { api } = useSignedIn();
  const resource = useResource(() => listVenues(api), "", { live: ["venues"] });
  const { busy, run } = useAction();
  /** null while closed; "new" to add one. */
  const [editing, setEditing] = useState<VenueRecord | "new" | null>(null);
  const [removing, setRemoving] = useState<VenueRecord | null>(null);

  return (
    <>
      <Link href="/events" className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-500">
        <Icon icon={faChevronLeft} />
        All events
      </Link>
      <PageHeader title="Venues">
        <Button onClick={() => setEditing("new")}>
          <Icon icon={faPlus} />
          New venue
        </Button>
      </PageHeader>

      <Loaded resource={resource}>
        {({ venues }) =>
          venues.length === 0 ? (
            <EmptyState icon={faLocationDot}>No venues yet. Add the first one.</EmptyState>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Name</TableHeader>
                  <TableHeader>Address</TableHeader>
                  <TableHeader>Website</TableHeader>
                  <TableHeader>Notes</TableHeader>
                  <TableHeader>
                    <span className="sr-only">Actions</span>
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {venues.map((venue) => (
                  <TableRow key={venue.venueId}>
                    <TableCell className="font-medium">
                      {venueLink(venue) ? (
                        <Link
                          href={venueLink(venue)!}
                          target="_blank"
                          rel="noreferrer"
                          className="underline"
                        >
                          {venue.name}
                        </Link>
                      ) : (
                        venue.name
                      )}
                    </TableCell>
                    <TableCell>{venue.address ?? "—"}</TableCell>
                    <TableCell>{venue.websiteUrl ?? "—"}</TableCell>
                    <TableCell className="whitespace-normal">{venue.notes ?? "—"}</TableCell>
                    <TableCell className="text-right">
                      <RowButton onClick={() => setEditing(venue)}>Edit</RowButton>
                      <RowButton onClick={() => setRemoving(venue)}>Delete</RowButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        }
      </Loaded>

      {editing ? (
        <VenueDialog
          venue={
            editing === "new"
              ? undefined
              : // As it is now, which may have changed since it was opened.
                (resource.data?.venues.find((venue) => venue.venueId === editing.venueId) ??
                editing)
          }
          onClose={() => setEditing(null)}
          onSaved={() => resource.reload()}
        />
      ) : null}
      <FormDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title={`Delete ${removing?.name ?? "venue"}?`}
        submitLabel="Delete Venue"
        busy={busy}
        onSubmit={() =>
          void run(async () => {
            await deleteVenue({ ...api, venueId: removing!.venueId });
            setRemoving(null);
            await resource.reload();
            return "Venue deleted";
          })
        }
      >
        <Text>Events already held there keep the venue name.</Text>
      </FormDialog>
    </>
  );
}
