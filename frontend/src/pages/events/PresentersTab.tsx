import {
  faArrowDown,
  faArrowUp,
  faCheck,
  faEllipsis,
  faFileLines,
  faGripVertical,
  faLock,
  faPlus,
  faTriangleExclamation,
  faUsers
} from "@fortawesome/free-solid-svg-icons";
import clsx from "clsx";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../../auth/AuthContext";
import { BioEditor } from "../../components/BioEditor";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField } from "../../components/catalyst/checkbox";
import {
  Dropdown,
  DropdownButton,
  DropdownItem,
  DropdownLabel,
  DropdownMenu
} from "../../components/catalyst/dropdown";
import { Field, Label } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
import { Link } from "../../components/catalyst/link";
import { Select } from "../../components/catalyst/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../../components/catalyst/table";
import { Text } from "../../components/catalyst/text";
import { Textarea } from "../../components/catalyst/textarea";
import { EmptyState, FormDialog, Icon, Panel, IconButton } from "../../components/ui";
import { People } from "../../components/People";
import { Tip } from "../../components/Tip";
import { gravatarFor, UserAvatar } from "../../components/UserAvatar";
import { ConfirmPresenterDialog } from "./ConfirmPresenterDialog";
import { useAction } from "../../hooks/useAction";
import { useDraft } from "../../hooks/useDraft";
import { useResource } from "../../hooks/useResource";
import {
  changeUserEmail,
  createPresenter,
  invitePresenter,
  listContacts,
  patchPresenter,
  ContactEntry,
  PresenterOnEventRecord,
  removePresenter,
  reorderPresenters
} from "../../lib/api";
import { formatDate, hasPassed } from "../../lib/dates";
import { historyLine } from "../../lib/history";
import { byPresentation, presentationIdOf, rosterOrder } from "../../lib/presentations";
import { isWebUrl, label } from "../../lib/format";
import { useEventContext } from "./context";
import { EventPhotoField } from "./EventPhotoField";
import { EventProfileView } from "./EventProfileView";
import { InvitationDialog } from "./InvitationDialog";
import { OrganizerContacts } from "./OrganizerContacts";
import { PresentationDialog } from "./PresentationDialog";

const emptyPresenter = {
  userId: "",
  /** Whether the picked person already has an address, which typing another would not change. */
  hasEmail: false,
  displayName: "",
  email: "",
  phone: "",
  pipelineStatus: "prospective"
};
const SUGGESTIONS = 5;
// Someone who says no is removed rather than marked, so there is no status for it.
const statuses = ["prospective", "invited", "confirmed"];

/** The importer and the app's own jobs make entries too, and are nobody's contact. */
const isPerson = (userId: string) => !/^(system|import)(:|$)/.test(userId);

function Dash() {
  return (
    <span aria-hidden="true" className="text-zinc-400">
      -
    </span>
  );
}

const cellButton =
  "inline-grid min-h-9 min-w-9 cursor-pointer place-items-center rounded-md hover:bg-zinc-950/5 focus-visible:outline-2 focus-visible:outline-accent dark:hover:bg-white/5";

/** The start of a bio, as plain text. */
function excerpt(html: string): string {
  const spaced = html.replace(/<\/(p|li)>|<br\s*\/?>/g, "$& ");
  const text = new DOMParser().parseFromString(spaced, "text/html").body.textContent ?? "";
  const plain = text.replace(/\s+/g, " ").trim();
  return plain.length > 160 ? `${plain.slice(0, 160).trimEnd()}…` : plain;
}

/** Something a presenter owes, ticked once it is in. */
function Tick({ done, what }: { done: boolean; what: string }) {
  return (
    <TableCell className="!px-2 text-center">
      {done ? <Icon icon={faCheck} className="text-green-600" /> : <Dash />}
      <span className="sr-only">
        {what} {done ? "provided" : "missing"}
      </span>
    </TableCell>
  );
}

/** Anyone already on record who matches what has been typed. */
function Suggestions({
  query,
  exclude,
  onPick
}: {
  query: string;
  exclude: string[];
  onPick: (entry: ContactEntry) => void;
}) {
  const { api } = useSignedIn();
  const resource = useResource(() => listContacts(api), "", { live: ["users", "presenters"] });
  const search = query.trim().toLowerCase();
  const matches = search
    ? (resource.data?.contacts ?? [])
        .filter((entry) => !entry.archivedAt)
        .filter(
          (entry) =>
            !exclude.includes(entry.userId) &&
            `${entry.name} ${entry.email ?? ""}`.toLowerCase().includes(search)
        )
        .slice(0, SUGGESTIONS)
    : [];

  if (resource.error) {
    return <Text>Suggestions are unavailable: {resource.error}</Text>;
  }

  return matches.length === 0 ? null : (
    <ul
      aria-label="Existing contacts"
      className="!mt-2 divide-y divide-zinc-950/5 rounded-lg border border-zinc-950/10 dark:divide-white/5 dark:border-white/10"
    >
      {matches.map((entry) => (
        <li key={entry.userId}>
          <button
            type="button"
            className="w-full cursor-pointer px-3 py-2 text-left text-sm hover:bg-zinc-950/5 dark:hover:bg-white/5"
            onClick={() => onPick(entry)}
          >
            <span className="block font-medium">{entry.name}</span>
            <span className="block text-zinc-500">
              {[entry.email, ...entry.history.map(historyLine)].filter(Boolean).join(" — ")}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export default function PresentersTab() {
  const { api } = useSignedIn();
  const { eventId, dashboard, users, organizerIds, nameFor, reload, locked, unlock } =
    useEventContext();
  // Nobody is invited to a night that is over.
  const past = hasPassed(dashboard.event);
  const invitable = !past && dashboard.event.status !== "cancelled";
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const added = useDraft(`presenter/new/${eventId}`, emptyPresenter);
  const form = added.values;
  const setForm = added.set;
  const [dragId, setDragId] = useState<string | null>(null);
  /** Whose details are open. */
  const [detailsFor, setDetailsFor] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  /** Who is about to be sent their invitation, as chosen here or by a task's link. */
  const [chosen, setInviteFor] = useState<string | null>(null);
  const [search, setSearch] = useSearchParams();
  const ordered = rosterOrder(dashboard.presenters);
  const lineup = ordered.filter((p) => p.pipelineStatus === "confirmed");
  const potential = ordered.filter((p) => ["prospective", "invited"].includes(p.pipelineStatus));
  // Whoever added them, until organizers are chosen.
  const organizersOf = (presenter: PresenterOnEventRecord) =>
    (presenter.organizerIds ?? [presenter.createdBy]).filter(isPerson);
  const presentationOf = (userId: string) =>
    presentationIdOf(
      dashboard.presenters.find((presenter) => presenter.userId === userId) ?? { userId }
    );
  const partnersOf = (userId: string) =>
    [...lineup, ...potential]
      .map((presenter) => presenter.userId)
      .filter((other) => other !== userId && presentationOf(other) === presentationOf(userId));
  const savedDetails = (userId: string) => {
    const presenter = dashboard.presenters.find((entry) => entry.userId === userId);
    return {
      programDisplayName: presenter?.programDisplayName ?? nameFor(userId),
      bio: presenter?.bio ?? "",
      headshotUrl: presenter?.headshotUrl ?? "",
      emceeNotes: presenter?.emceeNotes ?? "",
      internalNotes: presenter?.internalNotes ?? "",
      hiddenFromProgram: presenter?.hiddenFromProgram ?? false,
      organizerIds: presenter ? organizersOf(presenter) : [],
      presentsWith: partnersOf(userId)[0] ?? ""
    };
  };
  const detailsDraft = useDraft(
    `presenter/${eventId}/${detailsFor ?? ""}`,
    savedDetails(detailsFor ?? "")
  );
  const details = detailsFor ? { userId: detailsFor, ...detailsDraft.values } : null;
  const setDetails = detailsDraft.set;
  /** A confirmation waiting for the organizer to agree to it. */
  const [confirming, setConfirming] = useState<{
    name: string;
    email?: string;
    userId?: string;
    deactivated?: boolean;
    proceed: (sendInvitation: boolean) => void;
  } | null>(null);
  const emailOf = (userId: string) => users.find((user) => user.userId === userId)?.email;
  const isDeactivated = (userId: string) =>
    users.find((user) => user.userId === userId)?.status === "deactivated";
  /** Confirmed for a night still ahead, and has never signed in. */
  const lacksAccount = (userId: string) => {
    const user = users.find((entry) => entry.userId === userId);
    return (
      invitable &&
      lineup.some((presenter) => presenter.userId === userId) &&
      user !== undefined &&
      !user.authSubject &&
      user.status !== "deactivated"
    );
  };
  const invitedOn = (userId: string) => {
    const at = users.find((user) => user.userId === userId)?.invitedAt;
    return at && formatDate(at);
  };
  const asked = chosen ?? search.get("invite");
  const inviteFor = asked && lacksAccount(asked) ? asked : null;
  const closeInvitation = () => {
    setInviteFor(null);
    if (search.has("invite")) {
      setSearch({}, { replace: true });
    }
  };

  const change = (action: () => Promise<string>) =>
    run(async () => {
      const message = await action();
      await reload();
      return message;
    });

  /** The running order is of presentations, so those who share one move together. */
  const running = byPresentation(lineup).map((group) => group.map((p) => p.userId));
  const placeOf = (userId: string) => running.findIndex((group) => group.includes(userId));

  function move(userId: string, toIndex: number) {
    const order = [...running];
    const fromIndex = placeOf(userId);
    if (fromIndex === -1 || toIndex < 0 || toIndex >= order.length || fromIndex === toIndex) {
      return;
    }

    order.splice(toIndex, 0, ...order.splice(fromIndex, 1));
    const seen = Object.fromEntries(lineup.map((p) => [p.userId, p.orderIndex ?? ""]));
    void change(async () => {
      try {
        await reorderPresenters({ ...api, eventId, userIds: order.flat(), seen });
      } catch (error) {
        // Shows what it is now, whether or not that is why it was refused.
        await reload();
        throw error;
      }
      return "Presenter order updated";
    });
  }

  const setStatus = (userId: string, pipelineStatus: string, sendInvitation?: boolean) =>
    void change(async () => {
      await patchPresenter({ ...api, eventId, userId, body: { pipelineStatus, sendInvitation } });
      return `Presenter updated: ${nameFor(userId)}`;
    });

  const attach = (sendInvitation?: boolean) =>
    void change(async () => {
      const result = await createPresenter({
        ...api,
        eventId,
        body: {
          userId: form.userId || undefined,
          email: form.email || undefined,
          phone: form.phone || undefined,
          displayName: form.displayName || undefined,
          pipelineStatus: past ? "confirmed" : form.pipelineStatus,
          sendInvitation
        }
      });
      added.discard();
      setAdding(false);
      const verb = result.presenter.pipelineStatus === "confirmed" ? "confirmed" : "attached";
      return `Presenter ${verb}: ${result.user.displayName}`;
    });

  const confirmation = confirming ? (
    <ConfirmPresenterDialog
      {...confirming}
      onClose={() => setConfirming(null)}
      onConfirm={(sendInvitation) => {
        setConfirming(null);
        confirming.proceed(sendInvitation);
      }}
    />
  ) : null;

  /** One row each, with the place in the running order spanning those who share it. */
  const renderRow = (
    presenter: PresenterOnEventRecord,
    group: PresenterOnEventRecord[],
    index?: number
  ) => {
    const { userId } = presenter;
    const first = group[0] === presenter;
    const last = group[group.length - 1] === presenter;
    const names = group.map((member) => nameFor(member.userId)).join(" and ");
    const name = nameFor(userId);
    const user = users.find((entry) => entry.userId === userId);
    const tasks = dashboard.tasks.filter(
      (task) => task.subjectUserId === userId && task.status !== "dismissed"
    );
    const completed = tasks.filter((task) => task.status === "completed").length;
    const openDetails = () => setDetailsFor(userId);
    const uninvited = lacksAccount(userId) && !user?.invitedAt;
    const warning = !user?.email
      ? "No PK GO account, and no email address to invite. Add one"
      : user.invitedAt
        ? `No PK GO account: invited on ${formatDate(user.invitedAt)}, not signed up. Resend`
        : "No PK GO account, and not invited. Send the invitation";

    return (
      <TableRow
        key={userId}
        data-testid={`roster-row-${userId}`}
        draggable={index !== undefined && !locked}
        onDragStart={() => setDragId(userId)}
        onDragEnd={() => setDragId(null)}
        onDragOver={(event) => event.preventDefault()}
        onDrop={() => {
          if (dragId && index !== undefined) {
            move(dragId, index);
          }
          setDragId(null);
        }}
        className={clsx(
          dragId && group.some((member) => member.userId === dragId) && "opacity-50",
          !last && "[&>td:not([rowspan])]:border-b-transparent"
        )}
      >
        {index === undefined || !first ? null : (
          <TableCell rowSpan={group.length}>
            <div className="flex items-center [&_button]:!px-1.5">
              {locked ? null : <Icon icon={faGripVertical} className="cursor-grab text-zinc-400" />}
              <span className="w-5 text-center">{index + 1}</span>
              {locked ? null : (
                <>
                  <IconButton
                    aria-label={`Move ${names} up`}
                    disabled={busy || index === 0}
                    onClick={() => move(userId, index - 1)}
                  >
                    <Icon icon={faArrowUp} />
                  </IconButton>
                  <IconButton
                    aria-label={`Move ${names} down`}
                    disabled={busy || index === running.length - 1}
                    onClick={() => move(userId, index + 1)}
                  >
                    <Icon icon={faArrowDown} />
                  </IconButton>
                </>
              )}
            </div>
          </TableCell>
        )}
        {/* Under a shared place in the order this cell comes first, but isn't the first column. */}
        <TableCell className={clsx(index !== undefined && !first && "first:!pl-4")}>
          <div className="flex items-center gap-2">
            <Link
              href={`/${user?.status === "contact" ? "contacts" : "users"}/${userId}`}
              className="group flex items-center gap-3"
            >
              <UserAvatar person={user} src={user?.photoUrl} gravatar={user && gravatarFor(user)} />
              <span className="font-medium group-hover:underline">{name}</span>
            </Link>
            {lacksAccount(userId) ? (
              <Tip
                label={`${warning}: ${name}`}
                content={`${warning}.`}
                className={clsx(cellButton, "!min-h-7 !min-w-7 text-amber-500")}
                onClick={() => setInviteFor(userId)}
              >
                <Icon icon={faTriangleExclamation} />
              </Tip>
            ) : null}
          </div>
          {partnersOf(userId).length > 0 ? (
            <Text className="max-w-48 pl-11 whitespace-normal">
              Presents with {partnersOf(userId).map(nameFor).join(", ")}
            </Text>
          ) : null}
          {presenter.hiddenFromProgram ? <Text className="pl-11">Hidden from program</Text> : null}
        </TableCell>
        <TableCell>
          <Select
            aria-label={`Status of ${name}`}
            className="min-w-32"
            value={presenter.pipelineStatus}
            disabled={busy || locked}
            onChange={(e) => {
              const status = e.target.value;
              if (status === "confirmed" && !past) {
                setConfirming({
                  name,
                  email: emailOf(userId),
                  userId,
                  deactivated: isDeactivated(userId),
                  proceed: (send) => setStatus(userId, status, send)
                });
              } else {
                setStatus(userId, status);
              }
            }}
          >
            {statuses
              .filter((status) => !past || !["prospective", "invited"].includes(status))
              .map((status) => (
                <option key={status} value={status}>
                  {label(status)}
                </option>
              ))}
          </Select>
        </TableCell>
        <TableCell className="!px-2 text-center whitespace-normal">
          {organizersOf(presenter).length > 0 ? (
            <People userIds={organizersOf(presenter)} users={users} className="justify-center" />
          ) : (
            <>
              <Dash />
              <span className="sr-only">No organizers</span>
            </>
          )}
        </TableCell>
        <TableCell className="!px-2 text-center">
          {tasks.length > 0 ? `${completed}/${tasks.length}` : "-"}
        </TableCell>
        <TableCell className="!px-2 text-center">
          {presenter.bio ? (
            <Tip
              label={`Event bio of ${name}`}
              content={excerpt(presenter.bio)}
              className={clsx(cellButton, "text-zinc-500")}
              onClick={openDetails}
            >
              <Icon icon={faFileLines} />
            </Tip>
          ) : (
            <button
              type="button"
              aria-label={`Add event bio for ${name}`}
              title={locked ? "No bio" : "Add a bio"}
              className={cellButton}
              onClick={openDetails}
            >
              <Dash />
            </button>
          )}
        </TableCell>
        <TableCell className="!px-2 text-center">
          {isWebUrl(presenter.headshotUrl) ? (
            <button
              type="button"
              aria-label={`Event photo of ${name}`}
              className={cellButton}
              onClick={openDetails}
            >
              <img
                src={presenter.headshotUrl}
                alt=""
                className="size-9 rounded-sm object-cover ring-1 ring-zinc-950/20 dark:ring-white/20"
              />
            </button>
          ) : (
            <button
              type="button"
              aria-label={`Add event photo for ${name}`}
              title={locked ? "No event photo" : "Add an event photo"}
              className={cellButton}
              onClick={openDetails}
            >
              <Dash />
            </button>
          )}
        </TableCell>
        <Tick done={Boolean(presenter.hasVideoDetails)} what="Video details" />
        <TableCell>
          <Dropdown>
            <DropdownButton plain aria-label={`Actions for ${name}`}>
              <Icon icon={faEllipsis} />
            </DropdownButton>
            <DropdownMenu anchor="bottom end">
              <DropdownItem onClick={openDetails}>
                {locked ? <Icon icon={faLock} /> : null}
                <DropdownLabel>Details</DropdownLabel>
              </DropdownItem>
              {lacksAccount(userId) ? (
                <DropdownItem disabled={busy} onClick={() => setInviteFor(userId)}>
                  <DropdownLabel>{uninvited ? "Send Invitation" : "Resend Invite"}</DropdownLabel>
                </DropdownItem>
              ) : !past &&
                presenter.pipelineStatus === "confirmed" &&
                emailOf(userId) &&
                !isDeactivated(userId) ? (
                <DropdownItem
                  disabled={busy}
                  onClick={() =>
                    void change(async () => {
                      const result = await invitePresenter({ ...api, eventId, userId });
                      return result.invitationSent
                        ? `Presenter invited: ${name}`
                        : `${name} already has an account; no email sent`;
                    })
                  }
                >
                  <DropdownLabel>Resend Invite</DropdownLabel>
                </DropdownItem>
              ) : null}
              <DropdownItem onClick={() => setViewing(userId)}>
                <DropdownLabel>Presentation</DropdownLabel>
              </DropdownItem>
              <DropdownItem disabled={busy || locked} onClick={() => setRemoving(userId)}>
                <DropdownLabel>Remove from event</DropdownLabel>
              </DropdownItem>
            </DropdownMenu>
          </Dropdown>
        </TableCell>
      </TableRow>
    );
  };

  const table = (presenters: PresenterOnEventRecord[], inOrder: boolean) => (
    <Table>
      <TableHead>
        <TableRow>
          {inOrder ? <TableHeader>Order</TableHeader> : null}
          <TableHeader>Presenter</TableHeader>
          <TableHeader>Status</TableHeader>
          <TableHeader className="!px-2 text-center">Organizers</TableHeader>
          <TableHeader className="!px-2 text-center">Tasks</TableHeader>
          <TableHeader className="!px-2 text-center">Bio</TableHeader>
          <TableHeader className="!px-2 text-center">Photo</TableHeader>
          <TableHeader className="!px-2 text-center leading-4">
            Video
            <br />
            details
          </TableHeader>
          <TableHeader>
            <span className="sr-only">Actions</span>
          </TableHeader>
        </TableRow>
      </TableHead>
      <TableBody>
        {byPresentation(presenters).flatMap((group, index) =>
          group.map((presenter) => renderRow(presenter, group, inOrder ? index : undefined))
        )}
      </TableBody>
    </Table>
  );

  return (
    <div className="space-y-6">
      <Panel
        title="Lineup"
        description={
          locked
            ? "Confirmed presenters."
            : "Confirmed presenters. Drag rows, or use the arrows, to set the running order."
        }
        actions={
          <Button disabled={locked} onClick={() => setAdding(true)}>
            <Icon icon={faPlus} />
            Add presenter
          </Button>
        }
      >
        {lineup.length === 0 ? (
          <EmptyState icon={faUsers}>Nobody is confirmed yet.</EmptyState>
        ) : (
          table(lineup, true)
        )}
      </Panel>

      {past ? null : (
        <Panel title="Potential presenters">
          {potential.length === 0 ? (
            <EmptyState icon={faUsers}>Nobody is waiting to be confirmed.</EmptyState>
          ) : (
            table(potential, false)
          )}
        </Panel>
      )}

      <FormDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Remove from event"
        submitLabel="Remove Presenter"
        busy={busy}
        onSubmit={() =>
          void change(async () => {
            const userId = removing!;
            await removePresenter({ ...api, eventId, userId });
            setRemoving(null);
            return `Presenter removed: ${nameFor(userId)}`;
          })
        }
      >
        {removing ? (
          <Text>
            Remove {nameFor(removing)} from this event? Their open tasks here will close. If they
            were invited or confirmed, their contact history keeps that.
          </Text>
        ) : null}
      </FormDialog>

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add presenter"
        submitLabel="Attach Presenter"
        busy={busy}
        draft={added}
        onSubmit={() => {
          if (form.pipelineStatus === "confirmed" && !past) {
            setConfirming({
              name: form.displayName,
              email: form.email || undefined,
              userId: form.userId || undefined,
              deactivated: isDeactivated(form.userId),
              proceed: attach
            });
          } else {
            attach();
          }
        }}
      >
        {adding ? confirmation : null}
        <Field>
          <Label>Name</Label>
          <Input
            required
            maxLength={40}
            autoComplete="off"
            value={form.displayName}
            onChange={(e) => setForm({ userId: "", displayName: e.target.value })}
          />
        </Field>
        {adding && !form.userId ? (
          <Suggestions
            query={form.displayName}
            exclude={[...lineup, ...potential].map((presenter) => presenter.userId)}
            onPick={(entry) =>
              setForm({
                userId: entry.userId,
                hasEmail: Boolean(entry.email),
                displayName: entry.name,
                email: entry.email ?? "",
                phone: entry.phone ?? ""
              })
            }
          />
        ) : null}
        <Field>
          <Label>Email</Label>
          <Input
            type="email"
            value={form.email}
            onChange={(e) =>
              // A different address means someone else; a first one belongs to the person picked.
              setForm({
                userId: form.hasEmail ? "" : form.userId,
                email: e.target.value
              })
            }
          />
        </Field>
        <Field>
          <Label>Phone number</Label>
          <Input
            type="tel"
            value={form.phone}
            onChange={(e) => setForm({ phone: e.target.value })}
          />
        </Field>
        {past ? null : (
          <Field>
            <Label>Status</Label>
            <Select
              value={form.pipelineStatus}
              onChange={(e) => setForm({ pipelineStatus: e.target.value })}
            >
              <option value="prospective">Prospective</option>
              <option value="invited">Invited</option>
              <option value="confirmed">Confirmed</option>
            </Select>
          </Field>
        )}
      </FormDialog>

      {adding ? null : confirmation}

      {inviteFor ? (
        <InvitationDialog
          name={nameFor(inviteFor)}
          email={emailOf(inviteFor)}
          busy={busy}
          invitedOn={invitedOn(inviteFor)}
          onClose={closeInvitation}
          onSubmit={(email, send) => {
            const userId = inviteFor;
            void change(async () => {
              if (email) {
                await changeUserEmail({ ...api, userId, email, sendInvitation: send });
                closeInvitation();
                return send ? `Invitation sent to ${email}` : `Email saved: ${nameFor(userId)}`;
              }
              const result = await invitePresenter({ ...api, eventId, userId });
              closeInvitation();
              return result.invitationSent
                ? `Presenter invited: ${nameFor(userId)}`
                : `${nameFor(userId)} already has an account; no email sent`;
            });
          }}
        />
      ) : null}

      {viewing ? (
        <PresentationDialog
          eventId={eventId}
          userId={viewing}
          presentationId={presentationOf(viewing)}
          name={[viewing, ...partnersOf(viewing)].map(nameFor).join(", ")}
          onClose={() => setViewing(null)}
        />
      ) : null}

      {detailsFor && locked ? (
        <EventProfileView
          name={nameFor(detailsFor)}
          presenter={dashboard.presenters.find((p) => p.userId === detailsFor)}
          onClose={() => setDetailsFor(null)}
          onUnlock={unlock}
        />
      ) : null}

      <FormDialog
        open={details !== null && !locked}
        onClose={() => setDetailsFor(null)}
        draft={detailsDraft}
        labels={{
          programDisplayName: "Program Display Name",
          bio: "Bio",
          headshotUrl: "Photo",
          presentsWith: "Presents with",
          organizerIds: "Organizers",
          hiddenFromProgram: "Hide from public program",
          emceeNotes: "Emcee Notes",
          internalNotes: "Internal Notes"
        }}
        title={
          details ? (
            <span className="flex items-center gap-4">
              <UserAvatar
                person={users.find((user) => user.userId === details.userId)}
                src={
                  dashboard.presenters.find((p) => p.userId === details.userId)?.headshotUrl ||
                  users.find((user) => user.userId === details.userId)?.photoUrl
                }
                className="size-14"
              />
              <span>
                <span className="sr-only">Presenter details: </span>
                {nameFor(details.userId)}
              </span>
            </span>
          ) : null
        }
        submitLabel="Save Details"
        size="2xl"
        busy={busy}
        onSubmit={() =>
          void change(async () => {
            const { userId, ...draft } = details!;
            const saved = savedDetails(userId);
            const presented = partnersOf(userId)[0] ?? "";
            await patchPresenter({
              ...api,
              eventId,
              userId,
              body: {
                // Sent only when changed, so that saving other details leaves them be.
                bio: draft.bio === saved.bio ? undefined : draft.bio,
                headshotUrl:
                  draft.headshotUrl === saved.headshotUrl ? undefined : draft.headshotUrl,
                // Left as their own name, it follows their profile.
                programDisplayName:
                  draft.programDisplayName.trim() === nameFor(userId)
                    ? ""
                    : draft.programDisplayName,
                emceeNotes: draft.emceeNotes || undefined,
                internalNotes: draft.internalNotes || undefined,
                hiddenFromProgram: draft.hiddenFromProgram,
                organizerIds: draft.organizerIds,
                presentsWithUserId:
                  draft.presentsWith === presented ? undefined : draft.presentsWith
              }
            });
            detailsDraft.discard();
            setDetailsFor(null);
            return `Presenter details saved for ${nameFor(userId)}`;
          })
        }
      >
        {details ? (
          <>
            <Field>
              <Label>Program Display Name</Label>
              <Input
                value={details.programDisplayName}
                onChange={(e) => setDetails({ programDisplayName: e.target.value })}
              />
            </Field>
            <EventPhotoField
              key={details.userId}
              eventId={eventId}
              userId={details.userId}
              value={details.headshotUrl}
              onChange={(headshotUrl) => setDetails({ headshotUrl })}
            />
            <BioEditor
              label="Bio for this event (900 characters max)"
              value={details.bio}
              // The editor writes an empty box as an empty paragraph.
              onChange={(bio) => setDetails({ bio: bio === "<p></p>" ? "" : bio })}
            />
            <Field>
              <Label>Presents with</Label>
              <Select
                value={details.presentsWith}
                onChange={(e) => setDetails({ presentsWith: e.target.value })}
              >
                <option value="">Nobody; their own presentation</option>
                {[...lineup, ...potential]
                  .filter((presenter) => presenter.userId !== details.userId)
                  .map((presenter) => (
                    <option key={presenter.userId} value={presenter.userId}>
                      {nameFor(presenter.userId)}
                    </option>
                  ))}
              </Select>
            </Field>
            <OrganizerContacts
              selected={details.organizerIds}
              organizerIds={organizerIds}
              users={users}
              nameFor={nameFor}
              onChange={(selected) => setDetails({ organizerIds: selected })}
            />
            <CheckboxField>
              <Checkbox
                checked={details.hiddenFromProgram}
                onChange={(hiddenFromProgram) => setDetails({ hiddenFromProgram })}
              />
              <Label>Hide from public program</Label>
            </CheckboxField>
            <Field>
              <Label>Emcee Notes</Label>
              <Textarea
                value={details.emceeNotes}
                onChange={(e) => setDetails({ emceeNotes: e.target.value })}
              />
            </Field>
            <Field>
              <Label>Internal Notes</Label>
              <Textarea
                value={details.internalNotes}
                onChange={(e) => setDetails({ internalNotes: e.target.value })}
              />
            </Field>
          </>
        ) : null}
      </FormDialog>
    </div>
  );
}
