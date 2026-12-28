import { faChevronLeft } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Link } from "../components/catalyst/link";
import { Select } from "../components/catalyst/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/catalyst/table";
import { Text } from "../components/catalyst/text";
import { Textarea } from "../components/catalyst/textarea";
import { FormDialog, Icon, Loaded, PageHeader, Panel, StatusBadge } from "../components/ui";
import { useAction } from "../hooks/useAction";
import { useDirectory } from "../hooks/useDirectory";
import { useResource } from "../hooks/useResource";
import {
  addUserComment,
  archiveUser,
  changeUserEmail,
  deactivateUser,
  getUser,
  getUserAccount,
  inviteUser,
  issueGrant,
  listEvents,
  listUserComments,
  reactivateUser,
  resetUserPassword,
  revokeGrant,
  unarchiveUser
} from "../lib/api";
import { SlackAccessPanel } from "./users/SlackAccessPanel";
import { formatDate, formatDateTime, fromExpiryInput } from "../lib/dates";
import { isEmail } from "../lib/contact";
import { label } from "../lib/format";

type GrantKind = "org" | "event" | "standing";

const rolesByKind: Record<GrantKind, string[]> = {
  org: ["organizer", "admin"],
  event: ["presenter", "emcee", "volunteer"],
  standing: ["volunteer"]
};

function newGrant(kind: GrantKind = "org") {
  return { kind, role: rolesByKind[kind][0]!, eventId: "", expiresAt: "" };
}

function UserDetail({ userId }: { userId: string }) {
  const { api, access } = useSignedIn();
  const [deactivating, setDeactivating] = useState(false);
  const directory = useDirectory();
  const { busy, run } = useAction();
  const [grant, setGrant] = useState(newGrant);
  const [comment, setComment] = useState("");
  /** The address being typed, while the change dialog is open. */
  const [newEmail, setNewEmail] = useState<string | null>(null);
  const resource = useResource(async () => {
    const [user, comments, account, events] = await Promise.all([
      getUser({ ...api, userId }),
      listUserComments({ ...api, userId }),
      getUserAccount({ ...api, userId }),
      listEvents(api)
    ]);
    return {
      user: user.user,
      grants: user.grants,
      comments: comments.comments,
      account,
      events: events.events
    };
  });

  const change = (action: () => Promise<string>) =>
    run(async () => {
      const message = await action();
      await resource.reload();
      return message;
    });

  return (
    <Loaded resource={resource}>
      {({ user, grants, comments, account, events }) => {
        const who = user.email ?? user.displayName;
        const eventName = (id: string) => events.find((e) => e.eventId === id)?.name ?? id;
        const eventId = grant.eventId || events[0]?.eventId || "";
        const deactivated = user.status === "deactivated";
        const self = user.userId === access.userId;
        const active =
          Boolean(user.authSubject) ||
          (account.accountExists && account.userStatus !== "FORCE_CHANGE_PASSWORD");
        // Your own address is changed, and verified, on your Profile.
        const mayChangeEmail = userId !== access.userId && (access.isAdmin || !active);

        return (
          <>
            <PageHeader title={user.displayName} description={user.email ?? "No email"}>
              <StatusBadge status={user.status} />
              {user.archivedAt ? <StatusBadge status="archived" /> : null}
              <Button outline href={`/audit?entityType=User&entityId=${user.userId}`}>
                View audit log
              </Button>
              {access.isAdmin && deactivated ? (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void change(async () => {
                      await reactivateUser({ ...api, userId });
                      return `Reactivated: ${user.displayName}`;
                    })
                  }
                >
                  Reactivate
                </Button>
              ) : null}
              {access.isAdmin && user.status === "active" && !self ? (
                <Button outline disabled={busy} onClick={() => setDeactivating(true)}>
                  Deactivate
                </Button>
              ) : null}
              {access.isOrganizer && (user.archivedAt || user.status !== "active") ? (
                <Button
                  outline
                  disabled={busy}
                  onClick={() =>
                    void change(async () => {
                      const archived = Boolean(user.archivedAt);
                      await (archived ? unarchiveUser : archiveUser)({ ...api, userId });
                      return `${archived ? "Unarchived" : "Archived"}: ${user.displayName}`;
                    })
                  }
                >
                  {user.archivedAt ? "Unarchive" : "Archive"}
                </Button>
              ) : null}
            </PageHeader>

            <FormDialog
              open={deactivating}
              onClose={() => setDeactivating(false)}
              title={`Deactivate ${user.displayName}?`}
              submitLabel="Deactivate User"
              busy={busy}
              onSubmit={() =>
                void change(async () => {
                  await deactivateUser({ ...api, userId });
                  setDeactivating(false);
                  return `Deactivated: ${user.displayName}`;
                })
              }
            >
              <Text>
                They will no longer be able to sign in to PK GO until an admin reactivates them.
              </Text>
            </FormDialog>

            <div className="space-y-6">
              <Panel title="Account">
                <Text>
                  Account status:{" "}
                  {account.accountExists
                    ? `${account.userStatus ?? "unknown"}${account.enabled === false ? " (disabled)" : ""}`
                    : "no Cognito account yet"}
                  . Email-code and password sign-in are both supported. A password reset email also
                  creates a password for users who haven't set one.
                </Text>
                <Text>
                  Cognito groups: {account.groups.length > 0 ? account.groups.join(", ") : "none"}
                </Text>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    disabled={busy || !user.email || deactivated}
                    onClick={() =>
                      void change(async () => {
                        const result = await inviteUser({ ...api, userId });
                        return result.invitationSent
                          ? `Invitation sent or resent to ${who}`
                          : `Groups synced for ${user.displayName}`;
                      })
                    }
                  >
                    {account.accountExists ? "Resend Invite Email" : "Create Account & Invite"}
                  </Button>
                  <Button
                    outline
                    disabled={busy || !user.email || deactivated}
                    onClick={() =>
                      void change(async () => {
                        const result = await resetUserPassword({ ...api, userId });
                        return result.passwordResetSent
                          ? `Password setup/reset email sent to ${who}`
                          : `No Cognito account exists yet for ${user.displayName}`;
                      })
                    }
                  >
                    Send Password Reset
                  </Button>
                  {mayChangeEmail ? (
                    <Button outline disabled={busy} onClick={() => setNewEmail("")}>
                      {user.email ? "Change Email" : "Add Email"}
                    </Button>
                  ) : null}
                </div>
              </Panel>

              <FormDialog
                open={newEmail !== null}
                onClose={() => setNewEmail(null)}
                title={user.email ? "Change email" : "Add email"}
                submitLabel="Save Email"
                busy={busy || !isEmail(newEmail ?? "")}
                onSubmit={() => {
                  if (!isEmail(newEmail ?? "")) {
                    return;
                  }

                  void change(async () => {
                    const email = newEmail!.trim().toLowerCase();
                    const result = await changeUserEmail({ ...api, userId, email });
                    setNewEmail(null);
                    if (!result.signInUpdated) {
                      return `Email ${user.email ? "changed to" : "added:"} ${email}`;
                    }
                    return `${user.displayName} now signs in with ${email}. ${
                      result.previousAddressNotified
                        ? "The old address was notified."
                        : "The old address could not be notified."
                    }`;
                  });
                }}
              >
                <Text>
                  This is the address {user.displayName} signs in with. Check that it is theirs:
                  whoever reads that mailbox can get into the account.
                </Text>
                {user.email ? null : (
                  <Text>
                    If they are a confirmed presenter, saving this emails them their invitation.
                  </Text>
                )}
                <Field>
                  <Label>{user.email ? "New email" : "Email"}</Label>
                  <Input
                    type="email"
                    required
                    value={newEmail ?? ""}
                    onChange={(e) => setNewEmail(e.target.value)}
                  />
                </Field>
              </FormDialog>

              <SlackAccessPanel user={user} grants={grants} onChange={change} busy={busy} />

              <Panel title="Grants">
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableHeader>Role</TableHeader>
                      <TableHeader>Scope</TableHeader>
                      <TableHeader>Expires</TableHeader>
                      <TableHeader>
                        <span className="sr-only">Actions</span>
                      </TableHeader>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {grants.map((entry) => (
                      <TableRow key={entry.grantId}>
                        <TableCell>{label(entry.role)}</TableCell>
                        <TableCell>
                          {entry.eventId
                            ? eventName(entry.eventId)
                            : entry.kind === "org"
                              ? "Organization"
                              : label(entry.kind)}
                        </TableCell>
                        <TableCell>{formatDate(entry.expiresAt)}</TableCell>
                        <TableCell className="text-right">
                          <Button
                            plain
                            disabled={busy}
                            aria-label={`Revoke ${entry.role} grant`}
                            onClick={() =>
                              void change(async () => {
                                await revokeGrant({ ...api, userId, grantId: entry.grantId });
                                return "Grant revoked";
                              })
                            }
                          >
                            Revoke
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {grants.length === 0 ? <Text>No grants.</Text> : null}

                <form
                  className="mt-8"
                  onSubmit={(submitted) => {
                    submitted.preventDefault();
                    void change(async () => {
                      await issueGrant({
                        ...api,
                        userId,
                        body: {
                          kind: grant.kind,
                          role: grant.role,
                          eventId: grant.kind === "event" ? eventId || undefined : undefined,
                          expiresAt: fromExpiryInput(grant.expiresAt) || undefined
                        }
                      });
                      setGrant(newGrant());
                      return "Grant issued";
                    });
                  }}
                >
                  <FieldGroup>
                    <div className="grid gap-6 sm:grid-cols-2">
                      <Field>
                        <Label>Kind</Label>
                        <Select
                          value={grant.kind}
                          onChange={(e) =>
                            setGrant({
                              ...newGrant(e.target.value as GrantKind),
                              expiresAt: grant.expiresAt
                            })
                          }
                        >
                          <option value="org">Organization</option>
                          <option value="event">Event</option>
                          <option value="standing">Standing</option>
                        </Select>
                      </Field>
                      <Field>
                        <Label>Role</Label>
                        <Select
                          value={grant.role}
                          onChange={(e) => setGrant({ ...grant, role: e.target.value })}
                        >
                          {rolesByKind[grant.kind].map((role) => (
                            <option key={role} value={role}>
                              {label(role)}
                            </option>
                          ))}
                        </Select>
                      </Field>
                      {grant.kind === "event" ? (
                        <Field>
                          <Label>Event</Label>
                          <Select
                            value={eventId}
                            onChange={(e) => setGrant({ ...grant, eventId: e.target.value })}
                          >
                            {events.map((event) => (
                              <option key={event.eventId} value={event.eventId}>
                                {event.name}
                              </option>
                            ))}
                          </Select>
                        </Field>
                      ) : null}
                      <Field>
                        <Label>Expires on</Label>
                        <Input
                          type="date"
                          value={grant.expiresAt}
                          onChange={(e) => setGrant({ ...grant, expiresAt: e.target.value })}
                        />
                      </Field>
                    </div>
                    <Button type="submit" disabled={busy || (grant.kind === "event" && !eventId)}>
                      Issue Grant
                    </Button>
                  </FieldGroup>
                </form>
              </Panel>

              <Panel title="Organizer notes">
                <form
                  onSubmit={(submitted) => {
                    submitted.preventDefault();
                    void change(async () => {
                      await addUserComment({
                        ...api,
                        userId,
                        body: { body: comment.trim(), visibility: "organizer_only" }
                      });
                      setComment("");
                      return "Comment added";
                    });
                  }}
                >
                  <Field>
                    <Label>Note</Label>
                    <Textarea value={comment} onChange={(e) => setComment(e.target.value)} />
                  </Field>
                  <Button type="submit" className="mt-3" disabled={busy || !comment.trim()}>
                    Add Comment
                  </Button>
                </form>
                <ul className="mt-6 divide-y divide-zinc-950/5 dark:divide-white/5">
                  {comments.map((entry) => (
                    <li key={entry.commentId} className="py-3 text-sm/6">
                      <p className="whitespace-pre-wrap">{entry.body}</p>
                      <p className="text-zinc-500">
                        {directory.nameFor(entry.authorUserId)} · {formatDateTime(entry.createdAt)}
                      </p>
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}

export default function UserDetailPage() {
  const { userId = "" } = useParams();

  return (
    <>
      <Link href="/users" className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-500">
        <Icon icon={faChevronLeft} />
        All users
      </Link>
      {/* Keyed so that nothing typed for one user carries over to another. */}
      <UserDetail key={userId} userId={userId} />
    </>
  );
}
