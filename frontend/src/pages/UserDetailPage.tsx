import { faChevronLeft } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Description, Field, FieldGroup, Label } from "../components/catalyst/fieldset";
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
import {
  FormDialog,
  Icon,
  Loaded,
  PageHeader,
  Panel,
  StatusBadge,
  RowButton
} from "../components/ui";
import { BioEditor } from "../components/BioEditor";
import { OrganizerNotes } from "../components/OrganizerNotes";
import { ContactDetails } from "../components/ContactDetails";
import { isAcceptablePhone, PhoneField } from "../components/PhoneField";
import { PersonPhotoDialog } from "../components/PersonPhotoDialog";
import { DeletePersonDialog } from "../components/DeletePersonDialog";
import { gravatarFor, UserAvatar } from "../components/UserAvatar";
import { useAction } from "../hooks/useAction";
import { useDraft } from "../hooks/useDraft";
import { DraftNotice } from "../components/DraftNotice";
import { useDirectory } from "../hooks/useDirectory";
import { useResource } from "../hooks/useResource";
import {
  archiveUser,
  changeUserEmail,
  deactivateUser,
  getUserHandover,
  deleteUser,
  getSlackStatus,
  getUser,
  getUserAccount,
  inviteUser,
  issueGrant,
  listEvents,
  listProposals,
  reactivateUser,
  resetUserPassword,
  revokeGrant,
  unarchiveUser,
  updateUser,
  UserRecord
} from "../lib/api";
import { SlackAccessPanel } from "./users/SlackAccessPanel";
import { formatDate, fromExpiryInput } from "../lib/dates";
import { formatPhone, isEmail } from "../lib/contact";
import { hasPresented, historyLine } from "../lib/history";
import { sanitizeBioHtml } from "../lib/sanitize";
import { getAccess } from "../lib/access";
import { ProposalStatusBadge } from "../components/ProposalStatusBadge";
import { accountState, label } from "../lib/format";

type GrantKind = "org" | "event" | "standing";

const rolesByKind: Record<GrantKind, string[]> = {
  org: ["organizer", "admin"],
  event: ["presenter", "emcee", "volunteer"],
  standing: ["volunteer"]
};

const kindLabels: Record<GrantKind, string> = {
  org: "Organization",
  event: "Event",
  standing: "Standing"
};

interface Details {
  displayName: string;
  email: string;
  phone: string;
  pronouns: string;
  bio: string;
}

const detailsOf = (user: UserRecord): Details => ({
  displayName: user.displayName,
  email: user.email ?? "",
  phone: formatPhone(user.phone ?? ""),
  pronouns: user.pronouns ?? "",
  bio: user.bio ?? ""
});

/** Only what differs, so that saving one thing never trips over another. */
function changesTo(user: UserRecord, typed: Details): Partial<Details> {
  const saved = detailsOf(user);
  const next: Details = {
    displayName: typed.displayName.trim() || saved.displayName,
    // An address can be changed, not taken away.
    email: typed.email.trim().toLowerCase() || saved.email,
    phone: formatPhone(typed.phone.trim()),
    pronouns: typed.pronouns.trim(),
    bio: typed.bio
  };
  saved.email = saved.email.toLowerCase();

  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => value !== saved[key as keyof Details])
  );
}

/** Whether what is typed can be sent. */
function canSave(user: UserRecord, typed: Details) {
  const { email } = changesTo(user, typed);
  return (
    Boolean(typed.displayName.trim()) &&
    (!email || isEmail(email)) &&
    isAcceptablePhone(typed.phone, user.phone)
  );
}

function newGrant(kind: GrantKind) {
  return { kind, role: rolesByKind[kind][0]!, eventId: "", expiresAt: "" };
}

function UserDetail({ userId }: { userId: string }) {
  const { api, access } = useSignedIn();
  /** Set while asking to deactivate, with what they would have to hand over. */
  const [deactivating, setDeactivating] = useState<{
    taskCount: number;
    handoverTo: string;
  } | null>(null);
  const directory = useDirectory();
  const { busy, run } = useAction();
  const navigate = useNavigate();
  const fromContacts = useLocation().pathname.startsWith("/contacts");
  const [deleting, setDeleting] = useState(false);
  // Only admins make organizers and admins.
  const kinds: GrantKind[] = access.isAdmin ? ["org", "event", "standing"] : ["event", "standing"];
  const grantDraft = useDraft(`user/${userId}/grant`, newGrant(kinds[0]!));
  const grant = grantDraft.values;
  const setGrant = grantDraft.set;
  const [editing, setEditing] = useState(false);
  /** An edit that would send an invitation, waiting for the organizer to agree to it. */
  const [inviteOnSave, setInviteOnSave] = useState<Partial<Details> | null>(null);
  const [showingPhoto, setShowingPhoto] = useState(false);
  /** Asking for an address, to invite someone who has none yet. */
  const [inviting, setInviting] = useState(false);
  const inviteDraft = useDraft(`user/${userId}/invite`, { email: "" });
  const inviteEmail = inviteDraft.values.email;
  const load = async () => {
    const [user, account, events, slack, proposals] = await Promise.all([
      getUser({ ...api, userId }),
      getUserAccount({ ...api, userId }),
      listEvents(api),
      getSlackStatus(api),
      listProposals({ ...api, userId })
    ]);
    return {
      user: user.user,
      grants: user.grants,
      history: user.history,
      photos: user.photos ?? [],
      account,
      events: events.events,
      slackConfigured: slack.workspaceConfigured,
      proposals: proposals.proposals
    };
  };
  const resource = useResource(load, "", {
    live: ["users", "grants", "presenters", "events", "proposals"]
  });
  const person = resource.data?.user;
  const editDraft = useDraft(
    `user/${userId}`,
    person ? detailsOf(person) : { displayName: "", email: "", phone: "", pronouns: "", bio: "" },
    Boolean(person)
  );
  const edit = editDraft.values;

  const change = (action: () => Promise<string>) =>
    run(async () => {
      const message = await action();
      await resource.reload();
      return message;
    });

  return (
    <Loaded resource={resource}>
      {({ user, grants, history, photos, account, events, slackConfigured, proposals }) => {
        const who = user.email ?? user.displayName;
        const eventName = (id: string) => events.find((e) => e.eventId === id)?.name ?? id;
        const eventId = grant.eventId || events[0]?.eventId || "";
        const deactivated = user.status === "deactivated";
        const self = user.userId === access.userId;
        // An account can be older than the record of having invited them.
        const state =
          accountState(user) === "pending" && account.accountExists
            ? "invited"
            : accountState(user);
        const active = Boolean(user.authSubject);
        const contact = user.status === "contact";
        // Anyone who has presented stays on record.
        const presented = hasPresented(history);
        const saveDetails = (body: Partial<Details>, sendInvitation = false) =>
          void change(async () => {
            const result = await updateUser({
              ...api,
              userId,
              body: sendInvitation ? { ...body, sendInvitation } : body
            });
            await directory.reload();
            editDraft.discard();
            setEditing(false);
            if (!body.email || !result.signInUpdated) {
              return `Saved: ${result.user?.displayName ?? user.displayName}`;
            }
            if (!active) {
              return `Email changed to ${body.email}. Resend the invite so that it reaches them.`;
            }
            return `${user.displayName} now signs in with ${body.email}. ${
              result.previousAddressNotified
                ? "The old address was notified."
                : "The old address could not be notified."
            }`;
          });
        // A contact's own page is under Contacts, however it was reached.
        const back =
          fromContacts || contact
            ? { href: "/contacts", name: "All contacts" }
            : { href: "/users", name: "All users" };
        const mayManage =
          access.isAdmin || self || !getAccess({ ok: true, user, grants }).isOrganizer;
        // Your own address is changed, and verified, on your Profile.
        const mayChangeEmail = !self && mayManage && (access.isAdmin || !active);
        // Your own photo is changed on your Profile.
        const mayEditPhoto = !self && mayManage;

        return (
          <>
            <Link
              href={back.href}
              className="mb-4 inline-flex items-center gap-2 text-sm text-zinc-500"
            >
              <Icon icon={faChevronLeft} />
              {back.name}
            </Link>
            <PageHeader title={user.displayName}>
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
                <Button
                  outline
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const { taskCount } = await getUserHandover({ ...api, userId });
                      setDeactivating({ taskCount, handoverTo: access.userId });
                    })
                  }
                >
                  Deactivate
                </Button>
              ) : null}
              {mayManage && (user.archivedAt || (user.status !== "active" && !presented)) ? (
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
              {access.isAdmin && !presented && !self ? (
                <Button outline disabled={busy} onClick={() => setDeleting(true)}>
                  Delete
                </Button>
              ) : null}
            </PageHeader>

            <FormDialog
              open={Boolean(deactivating)}
              onClose={() => setDeactivating(null)}
              title={`Deactivate ${user.displayName}?`}
              submitLabel="Deactivate User"
              busy={busy}
              onSubmit={() =>
                void change(async () => {
                  await deactivateUser({
                    ...api,
                    userId,
                    handoverTo: deactivating?.taskCount ? deactivating.handoverTo : undefined
                  });
                  setDeactivating(null);
                  return `Deactivated: ${user.displayName}`;
                })
              }
            >
              <Text>
                They will no longer be able to sign in to PK GO until an admin reactivates them.
              </Text>
              {deactivating?.taskCount ? (
                <Field>
                  <Label>
                    Hand over {deactivating.taskCount} open task
                    {deactivating.taskCount === 1 ? "" : "s"} to
                  </Label>
                  <Select
                    value={deactivating.handoverTo}
                    onChange={(e) =>
                      setDeactivating({ ...deactivating, handoverTo: e.target.value })
                    }
                  >
                    <option value={access.userId}>Me</option>
                    {directory.organizerIds
                      .filter((id) => id !== access.userId && id !== userId)
                      .map((id) => (
                        <option key={id} value={id}>
                          {directory.nameFor(id)}
                        </option>
                      ))}
                    <option value="claimable">Nobody (claimable)</option>
                  </Select>
                </Field>
              ) : null}
            </FormDialog>

            <DeletePersonDialog
              name={deleting ? user.displayName : undefined}
              busy={busy}
              onClose={() => setDeleting(false)}
              onDelete={() =>
                void run(async () => {
                  await deleteUser({ ...api, userId });
                  await directory.reload();
                  void navigate(back.href);
                  return `Deleted: ${user.displayName}`;
                })
              }
            />

            <div className="space-y-6">
              <Panel
                title="Details"
                actions={
                  mayManage ? (
                    <Button outline disabled={busy} onClick={() => setEditing(true)}>
                      Edit
                    </Button>
                  ) : null
                }
              >
                <div className="flex flex-wrap items-start gap-4">
                  {user.photoUrl || mayEditPhoto ? (
                    <button
                      type="button"
                      className="cursor-pointer rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      aria-label={`${user.displayName}'s photo`}
                      onClick={() => setShowingPhoto(true)}
                    >
                      <UserAvatar
                        person={user}
                        src={user.photoUrl}
                        gravatar={user.photoUrl ? undefined : gravatarFor(user)}
                        className="size-20 text-2xl"
                      />
                    </button>
                  ) : (
                    <UserAvatar
                      person={user}
                      gravatar={gravatarFor(user)}
                      className="size-20 text-2xl"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-3">
                    <ContactDetails user={user} />
                    {user.bio ? (
                      <div
                        className="rich-text text-sm"
                        dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(user.bio) }}
                      />
                    ) : null}
                  </div>
                </div>
              </Panel>

              {showingPhoto ? (
                <PersonPhotoDialog
                  user={user}
                  photos={photos}
                  api={api}
                  editable={mayEditPhoto}
                  busy={busy}
                  onClose={() => setShowingPhoto(false)}
                  change={(action) =>
                    change(async () => {
                      const message = await action();
                      await directory.reload();
                      return message;
                    })
                  }
                />
              ) : null}

              <Panel title="History">
                {history.length === 0 ? (
                  <Text>Not yet associated with any events</Text>
                ) : (
                  <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
                    {[...history].reverse().map((item) => (
                      <li key={item.eventId} className="py-2 text-sm/6">
                        <Link href={`/events/${item.eventId}`} className="hover:underline">
                          {historyLine(item)}
                        </Link>
                        <span className="text-zinc-500"> · {formatDate(item.eventDate)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>

              {proposals.length ? (
                <Panel title="Proposals">
                  <ul className="divide-y divide-zinc-950/5 dark:divide-white/5">
                    {proposals.map((proposal) => (
                      <li
                        key={proposal.proposalId}
                        className="flex flex-wrap items-center gap-2 py-2 text-sm/6"
                      >
                        <Link
                          href={`/proposals/${proposal.proposalId}`}
                          className="hover:underline"
                        >
                          {proposal.title}
                        </Link>
                        <span className="text-zinc-500">{formatDate(proposal.submittedAt)}</span>
                        <ProposalStatusBadge status={proposal.status} />
                      </li>
                    ))}
                  </ul>
                </Panel>
              ) : null}

              <Panel title="Account">
                <Text>
                  {deactivated
                    ? "Deactivated, so they can't sign in."
                    : contact && !active && state !== "invited"
                      ? "Contact with no PK GO account"
                      : active
                        ? "Signs in with a code sent by email, or with a password if they have set one."
                        : state === "invited"
                          ? `Invited${user.invitedAt ? ` on ${formatDate(user.invitedAt)}` : ""}. They haven't signed in yet.`
                          : "Not invited yet. The invitation is emailed to them."}
                </Text>
                <div className="mt-4 flex flex-wrap gap-2">
                  {mayManage && !deactivated && !active ? (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        !user.email
                          ? setInviting(true)
                          : void change(async () => {
                              const result = await inviteUser({ ...api, userId });
                              return result.invitationSent
                                ? `Invitation sent to ${who}`
                                : `${user.displayName} already has an account`;
                            })
                      }
                    >
                      {state === "invited" ? "Resend Invite" : "Invite to PK GO"}
                    </Button>
                  ) : null}
                  {mayManage && active && !deactivated ? (
                    <Button
                      outline
                      disabled={busy || !user.email}
                      onClick={() =>
                        void change(async () => {
                          const result = await resetUserPassword({ ...api, userId });
                          return result.passwordResetSent
                            ? `Password reset email sent to ${who}`
                            : `No account exists yet for ${user.displayName}`;
                        })
                      }
                    >
                      Send Password Reset
                    </Button>
                  ) : null}
                </div>
              </Panel>

              <FormDialog
                open={inviting}
                onClose={() => setInviting(false)}
                draft={inviteDraft}
                title={`Invite ${user.displayName} to PK GO`}
                submitLabel="Send Invitation"
                busy={busy || !isEmail(inviteEmail)}
                onSubmit={() => {
                  if (!isEmail(inviteEmail)) {
                    return;
                  }

                  void change(async () => {
                    const email = inviteEmail.trim().toLowerCase();
                    const saved = await changeUserEmail({ ...api, userId, email });
                    if (!saved.user?.invitedAt) {
                      await inviteUser({ ...api, userId });
                    }
                    inviteDraft.discard();
                    setInviting(false);
                    return `Invitation sent to ${email}`;
                  });
                }}
              >
                <Text>
                  They have no email address yet. This is the one they will sign in with, so check
                  that it is theirs.
                </Text>
                <Field>
                  <Label>Email</Label>
                  <Input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => inviteDraft.set({ email: e.target.value })}
                  />
                </Field>
              </FormDialog>

              {editing ? (
                <FormDialog
                  open
                  onClose={() => setEditing(false)}
                  draft={editDraft}
                  labels={{
                    displayName: "Display name",
                    email: "Email",
                    phone: "Phone",
                    pronouns: "Pronouns",
                    bio: "Bio"
                  }}
                  title={`Edit ${user.displayName}`}
                  submitLabel="Save"
                  size="2xl"
                  busy={busy || !canSave(user, edit)}
                  onSubmit={() => {
                    if (!canSave(user, edit)) {
                      return;
                    }

                    const body = changesTo(user, edit);
                    // A confirmed presenter can be invited as soon as they have an address.
                    const upcoming = history.some((item) => item.outcome === "confirmed");
                    const uninvited = !active && !user.invitedAt && !deactivated;
                    if (uninvited && !user.email && body.email && upcoming) {
                      setInviteOnSave(body);
                      return;
                    }
                    saveDetails(body);
                  }}
                >
                  {inviteOnSave ? (
                    <FormDialog
                      open
                      onClose={() => setInviteOnSave(null)}
                      title={`Invite ${user.displayName}?`}
                      submitLabel="Save and Send Invitation"
                      secondary={{
                        label: "Save Without Sending",
                        onClick: () => {
                          setInviteOnSave(null);
                          saveDetails(inviteOnSave);
                        }
                      }}
                      busy={busy}
                      onSubmit={() => {
                        setInviteOnSave(null);
                        saveDetails(inviteOnSave, true);
                      }}
                    >
                      <Text>
                        {user.displayName} is a confirmed presenter. You can email an invitation to{" "}
                        {inviteOnSave.email} now, or save the address and send it later.
                      </Text>
                    </FormDialog>
                  ) : null}
                  <FieldGroup>
                    <Field>
                      <Label>Display name</Label>
                      <Input
                        required
                        value={edit.displayName}
                        onChange={(e) => editDraft.set({ displayName: e.target.value })}
                      />
                    </Field>
                    <Field disabled={!mayChangeEmail}>
                      <Label>Email</Label>
                      {/* A contact's address is just something on record. */}
                      {contact && mayChangeEmail ? null : (
                        <Description>
                          {mayChangeEmail
                            ? `This is the address they ${active ? "" : "will "}sign in with. Check that it is theirs: whoever reads that mailbox can get into the account.${
                                user.email
                                  ? ""
                                  : " If they are a confirmed presenter, you will be asked whether to send their invitation."
                              }`
                            : self
                              ? "Change your own address on your Profile."
                              : "Only an admin can change this address."}
                        </Description>
                      )}
                      <Input
                        type="email"
                        value={edit.email}
                        onChange={(e) => editDraft.set({ email: e.target.value })}
                      />
                    </Field>
                    <PhoneField
                      value={edit.phone}
                      saved={user.phone}
                      onChange={(phone) => editDraft.set({ phone })}
                    />
                    <Field>
                      <Label>Pronouns</Label>
                      <Input
                        value={edit.pronouns}
                        onChange={(e) => editDraft.set({ pronouns: e.target.value })}
                      />
                    </Field>
                    <BioEditor
                      label="Bio"
                      value={edit.bio}
                      onChange={(bio) => editDraft.set({ bio })}
                    />
                  </FieldGroup>
                </FormDialog>
              ) : null}

              {slackConfigured && mayManage && !contact ? (
                <SlackAccessPanel user={user} grants={grants} onChange={change} busy={busy} />
              ) : null}

              {contact ? null : (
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
                            {mayManage && (access.isAdmin || entry.kind !== "org") ? (
                              <RowButton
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
                              </RowButton>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {grants.length === 0 ? <Text>No grants.</Text> : null}

                  {mayManage ? (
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
                          grantDraft.discard();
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
                              {kinds.map((kind) => (
                                <option key={kind} value={kind}>
                                  {kindLabels[kind]}
                                </option>
                              ))}
                            </Select>
                          </Field>
                          <Field>
                            <Label>Role</Label>
                            <Select
                              value={grant.role}
                              onChange={(e) => setGrant({ role: e.target.value })}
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
                                onChange={(e) => setGrant({ eventId: e.target.value })}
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
                              onChange={(e) => setGrant({ expiresAt: e.target.value })}
                            />
                          </Field>
                        </div>
                        <DraftNotice draft={grantDraft} discard />
                        <Button
                          type="submit"
                          disabled={busy || (grant.kind === "event" && !eventId)}
                        >
                          Issue Grant
                        </Button>
                      </FieldGroup>
                    </form>
                  ) : (
                    <Text className="mt-4">
                      Only an admin can change another organizer's or admin's account and access.
                    </Text>
                  )}
                </Panel>
              )}

              <OrganizerNotes userId={userId} nameFor={directory.nameFor} />
            </div>
          </>
        );
      }}
    </Loaded>
  );
}

export default function UserDetailPage() {
  const { userId = "" } = useParams();

  // Keyed so that nothing typed for one person carries over to another.
  return <UserDetail key={userId} userId={userId} />;
}
