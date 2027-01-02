import { faPlus, faUsers } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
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
import { EmptyState, FormDialog, Icon, Loaded, PageHeader, StatusBadge } from "../components/ui";
import { isAcceptablePhone, PhoneField } from "../components/PhoneField";
import { ShowArchived } from "../components/ShowArchived";
import { gravatarFor, UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { useDraft } from "../hooks/useDraft";
import { useDirectory } from "../hooks/useDirectory";
import { createUser } from "../lib/api";
import { accountState } from "../lib/format";

const emptyUser = { email: "", displayName: "", phone: "" };

export default function UsersPage() {
  const { api } = useSignedIn();
  const directory = useDirectory();
  const navigate = useNavigate();
  const { busy, run } = useAction();
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const draft = useDraft("user/new", emptyUser);
  const form = draft.values;
  const query = search.trim().toLowerCase();

  async function submit() {
    if (!isAcceptablePhone(form.phone)) {
      return;
    }

    let userId = "";
    const created = await run(async () => {
      const result = await createUser({
        ...api,
        body: {
          email: form.email || undefined,
          displayName: form.displayName || undefined,
          phone: form.phone || undefined
        }
      });
      userId = result.user?.userId ?? "";
      return `User created: ${result.user?.displayName ?? form.displayName}`;
    });

    if (created) {
      draft.discard();
      setCreating(false);
      if (userId) {
        void navigate(`/users/${userId}`);
      } else {
        await directory.reload();
      }
    }
  }

  return (
    <>
      <PageHeader title="Users & Access">
        <Button onClick={() => setCreating(true)}>
          <Icon icon={faPlus} />
          New user
        </Button>
      </PageHeader>

      <Field className="mb-4 max-w-md">
        <Label>Search</Label>
        <Input type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Field>
      <ShowArchived checked={showArchived} onChange={setShowArchived} />

      <Loaded resource={directory}>
        {({ users }) => {
          const shown = users.filter(
            (user) =>
              (showArchived || !user.archivedAt) &&
              // Contacts are listed on their own page until they become users.
              user.status !== "contact" &&
              (!query ||
                user.displayName.toLowerCase().includes(query) ||
                user.email?.toLowerCase().includes(query))
          );

          return shown.length === 0 ? (
            <EmptyState icon={faUsers}>No users match.</EmptyState>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>Name</TableHeader>
                  <TableHeader>Email</TableHeader>
                  <TableHeader>Status</TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((user) => (
                  <TableRow
                    key={user.userId}
                    href={`/users/${user.userId}`}
                    title={user.displayName}
                  >
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <UserAvatar
                          person={user}
                          src={user.photoUrl}
                          gravatar={gravatarFor(user)}
                        />
                        <span className="font-medium">{user.displayName}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-zinc-500">{user.email ?? "—"}</TableCell>
                    <TableCell>
                      <StatusBadge status={accountState(user)} />
                      {user.archivedAt ? <StatusBadge status="archived" /> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          );
        }}
      </Loaded>

      <FormDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="New user"
        submitLabel="Create User"
        busy={busy || !isAcceptablePhone(form.phone)}
        onSubmit={() => void submit()}
        draft={draft}
      >
        <Field>
          <Label>Email</Label>
          <Input
            type="email"
            value={form.email}
            onChange={(e) => draft.set({ email: e.target.value })}
          />
        </Field>
        <Field>
          <Label>Display Name</Label>
          <Input
            maxLength={40}
            value={form.displayName}
            onChange={(e) => draft.set({ displayName: e.target.value })}
          />
        </Field>
        <PhoneField value={form.phone} onChange={(phone) => draft.set({ phone })} />
      </FormDialog>
    </>
  );
}
