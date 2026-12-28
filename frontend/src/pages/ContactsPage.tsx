import { faAddressBook } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { Field, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/catalyst/table";
import { ShowArchived } from "../components/ShowArchived";
import { EmptyState, Loaded, PageHeader, StatusBadge } from "../components/ui";
import { useResource } from "../hooks/useResource";
import { listContacts } from "../lib/api";
import { historyLine } from "../lib/history";

export default function ContactsPage() {
  const { api } = useSignedIn();
  const resource = useResource(() => listContacts(api));
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const query = search.trim().toLowerCase();

  return (
    <>
      <PageHeader title="Contacts" description="Everyone on record, with or without an account" />
      <Field className="mb-4 max-w-md">
        <Label>Search</Label>
        <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      <ShowArchived checked={showArchived} onChange={setShowArchived} />
      <Loaded resource={resource}>
        {({ contacts }) => {
          const shown = contacts.filter(
            (contact) =>
              (showArchived || !contact.archivedAt) &&
              `${contact.name} ${contact.email ?? ""}`.toLowerCase().includes(query)
          );

          return shown.length === 0 ? (
            <EmptyState icon={faAddressBook}>No contacts match.</EmptyState>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Name</TableHeader>
                  <TableHeader>Email</TableHeader>
                  <TableHeader>Phone</TableHeader>
                  <TableHeader>History</TableHeader>
                  <TableHeader>Account</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((contact) => (
                  <TableRow
                    key={contact.userId}
                    href={`/users/${contact.userId}`}
                    title={contact.name}
                  >
                    <TableCell className="font-medium">{contact.name}</TableCell>
                    <TableCell className="text-zinc-500">{contact.email ?? "—"}</TableCell>
                    <TableCell>{contact.phone ?? "—"}</TableCell>
                    <TableCell className="whitespace-normal">
                      {contact.history.length === 0
                        ? "—"
                        : contact.history.map((item) => (
                            <div key={item.eventId}>{historyLine(item)}</div>
                          ))}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={contact.status} />
                      {contact.archivedAt ? <StatusBadge status="archived" /> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          );
        }}
      </Loaded>
    </>
  );
}
