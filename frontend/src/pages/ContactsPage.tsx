import { faAddressBook, faEllipsis } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import {
  Dropdown,
  DropdownButton,
  DropdownItem,
  DropdownLabel,
  DropdownMenu
} from "../components/catalyst/dropdown";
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
import { DeletePersonDialog } from "../components/DeletePersonDialog";
import { ShowArchived } from "../components/ShowArchived";
import { EmptyState, Icon, Loaded, PageHeader, StatusBadge } from "../components/ui";
import { gravatarFor, UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { useResource } from "../hooks/useResource";
import { archiveUser, ContactEntry, deleteUser, listContacts, unarchiveUser } from "../lib/api";
import { hasPresented, historySummary } from "../lib/history";

export default function ContactsPage() {
  const { api, access } = useSignedIn();
  const { busy, run } = useAction();
  const [deleting, setDeleting] = useState<ContactEntry>();
  const resource = useResource(() => listContacts(api));
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const query = search.trim().toLowerCase();

  const change = (action: () => Promise<string>) =>
    run(async () => {
      const message = await action();
      await resource.reload();
      return message;
    });

  /** What may be done to someone. Anyone who has presented stays on record. */
  function actionsFor(contact: ContactEntry) {
    const { userId, name } = contact;
    const presented = hasPresented(contact.history);
    const archive =
      contact.archivedAt || (!presented && contact.status !== "active")
        ? () =>
            void change(async () => {
              await (contact.archivedAt ? unarchiveUser : archiveUser)({ ...api, userId });
              return `${contact.archivedAt ? "Unarchived" : "Archived"}: ${name}`;
            })
        : undefined;
    const remove =
      access.isAdmin && !presented && userId !== access.userId
        ? () => setDeleting(contact)
        : undefined;

    return archive || remove ? (
      <Dropdown>
        <DropdownButton plain aria-label={`Actions for ${name}`}>
          <Icon icon={faEllipsis} />
        </DropdownButton>
        <DropdownMenu anchor="bottom end">
          {archive ? (
            <DropdownItem disabled={busy} onClick={archive}>
              <DropdownLabel>{contact.archivedAt ? "Unarchive" : "Archive"}</DropdownLabel>
            </DropdownItem>
          ) : null}
          {remove ? (
            <DropdownItem disabled={busy} onClick={remove}>
              <DropdownLabel>Delete</DropdownLabel>
            </DropdownItem>
          ) : null}
        </DropdownMenu>
      </Dropdown>
    ) : null;
  }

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
                  <TableHeader>
                    <span className="sr-only">Actions</span>
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((contact) => (
                  <TableRow
                    key={contact.userId}
                    href={`/contacts/${contact.userId}`}
                    title={contact.name}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          person={{ ...contact, displayName: contact.name }}
                          src={contact.photoUrl}
                          gravatar={gravatarFor(contact)}
                        />
                        <span className="font-medium">{contact.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-zinc-500">{contact.email ?? "—"}</TableCell>
                    <TableCell>{contact.phone ?? "—"}</TableCell>
                    <TableCell className="whitespace-normal">
                      {historySummary(contact.history)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={contact.status} />
                      {contact.archivedAt ? <StatusBadge status="archived" /> : null}
                    </TableCell>
                    <TableCell className="text-right">
                      {/* Above the link that covers the row. */}
                      <div className="relative">{actionsFor(contact)}</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          );
        }}
      </Loaded>
      <DeletePersonDialog
        name={deleting?.name}
        busy={busy}
        onClose={() => setDeleting(undefined)}
        onDelete={() =>
          void change(async () => {
            const { userId, name } = deleting!;
            await deleteUser({ ...api, userId });
            setDeleting(undefined);
            return `Deleted: ${name}`;
          })
        }
      />
    </>
  );
}
