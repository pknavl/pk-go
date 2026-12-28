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
import { EmptyState, Loaded, PageHeader, StatusBadge } from "../components/ui";
import { useResource } from "../hooks/useResource";
import { listContacts } from "../lib/api";
import { label } from "../lib/format";

export default function ContactsPage() {
  const { api } = useSignedIn();
  const resource = useResource(() => listContacts(api));
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();

  return (
    <>
      <PageHeader title="Contacts" description="Everyone on record, with or without an account" />
      <Field className="mb-6 max-w-md">
        <Label>Search</Label>
        <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      <Loaded resource={resource}>
        {({ contacts }) => {
          const shown = contacts.filter((contact) =>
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
                  <TableHeader>Presentations</TableHeader>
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
                      {contact.history
                        .map((item) => `${item.eventName} (${label(item.pipelineStatus)})`)
                        .join(", ") || "—"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={contact.status} />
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
