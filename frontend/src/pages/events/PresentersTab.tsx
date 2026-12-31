import {
  faArrowDown,
  faArrowUp,
  faEllipsis,
  faGripVertical,
  faPlus,
  faUsers
} from "@fortawesome/free-solid-svg-icons";
import clsx from "clsx";
import { useState } from "react";
import { useSignedIn } from "../../auth/AuthContext";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField, CheckboxGroup } from "../../components/catalyst/checkbox";
import {
  Dropdown,
  DropdownButton,
  DropdownItem,
  DropdownLabel,
  DropdownMenu
} from "../../components/catalyst/dropdown";
import { Field, Fieldset, Label, Legend } from "../../components/catalyst/fieldset";
import { Input } from "../../components/catalyst/input";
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
import { EmptyState, FormDialog, Icon, Panel, StatusBadge } from "../../components/ui";
import { People } from "../../components/People";
import { gravatarFor, UserAvatar } from "../../components/UserAvatar";
import { ConfirmPresenterDialog } from "./ConfirmPresenterDialog";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import {
  createPresenter,
  invitePresenter,
  listContacts,
  patchPresenter,
  ContactEntry,
  PresenterOnEventRecord,
  removePresenter,
  reorderPresenters
} from "../../lib/api";
import { historyLine } from "../../lib/history";
import { byPresentation, presentationIdOf, rosterOrder } from "../../lib/presentations";
import { shownStatus } from "../../lib/tasks";
import { label } from "../../lib/format";
import { sanitizeBioHtml } from "../../lib/sanitize";
import { useEventContext } from "./context";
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
  const resource = useResource(() => listContacts(api));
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
  const { eventId, dashboard, users, organizerIds, nameFor, reload } = useEventContext();
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyPresenter);
  const [dragId, setDragId] = useState<string | null>(null);
  const [details, setDetails] = useState<{
    userId: string;
    programDisplayName: string;
    emceeNotes: string;
    internalNotes: string;
    includeInProgram: boolean;
    organizerIds: string[];
    presentsWith: string;
  } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const ordered = rosterOrder(dashboard.presenters);
  const lineup = ordered.filter((p) => p.pipelineStatus === "confirmed");
  const potential = ordered.filter((p) => ["prospective", "invited"].includes(p.pipelineStatus));
  const organizersOf = (presenter: PresenterOnEventRecord) =>
    presenter.organizerIds ?? [presenter.createdBy];
  const presentationOf = (userId: string) =>
    presentationIdOf(
      dashboard.presenters.find((presenter) => presenter.userId === userId) ?? { userId }
    );
  const partnersOf = (userId: string) =>
    [...lineup, ...potential]
      .map((presenter) => presenter.userId)
      .filter((other) => other !== userId && presentationOf(other) === presentationOf(userId));
  /** A confirmation waiting for the organizer to agree to it. */
  const [confirming, setConfirming] = useState<{
    name: string;
    email?: string;
    userId?: string;
    deactivated?: boolean;
    proceed: () => void;
  } | null>(null);
  const emailOf = (userId: string) => users.find((user) => user.userId === userId)?.email;
  const isDeactivated = (userId: string) =>
    users.find((user) => user.userId === userId)?.status === "deactivated";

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
    void change(async () => {
      await reorderPresenters({ ...api, eventId, userIds: order.flat() });
      return "Presenter order updated";
    });
  }

  const setStatus = (userId: string, pipelineStatus: string) =>
    void change(async () => {
      await patchPresenter({ ...api, eventId, userId, body: { pipelineStatus } });
      return `Presenter updated: ${nameFor(userId)}`;
    });

  const attach = () =>
    void change(async () => {
      const result = await createPresenter({
        ...api,
        eventId,
        body: {
          userId: form.userId || undefined,
          email: form.email || undefined,
          phone: form.phone || undefined,
          displayName: form.displayName || undefined,
          pipelineStatus: form.pipelineStatus
        }
      });
      setForm(emptyPresenter);
      setAdding(false);
      const verb = result.presenter.pipelineStatus === "confirmed" ? "confirmed" : "attached";
      return `Presenter ${verb}: ${result.user.displayName}`;
    });

  const confirmation = confirming ? (
    <ConfirmPresenterDialog
      {...confirming}
      onClose={() => setConfirming(null)}
      onConfirm={() => {
        setConfirming(null);
        confirming.proceed();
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
    const tasks = dashboard.tasks.filter((task) => task.subjectUserId === userId);

    return (
      <TableRow
        key={userId}
        data-testid={`roster-row-${userId}`}
        draggable={index !== undefined}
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
            <div className="flex items-center gap-1">
              <Icon icon={faGripVertical} className="cursor-grab text-zinc-400" />
              <span className="w-5 text-center">{index + 1}</span>
              <Button
                plain
                aria-label={`Move ${names} up`}
                disabled={busy || index === 0}
                onClick={() => move(userId, index - 1)}
              >
                <Icon icon={faArrowUp} />
              </Button>
              <Button
                plain
                aria-label={`Move ${names} down`}
                disabled={busy || index === running.length - 1}
                onClick={() => move(userId, index + 1)}
              >
                <Icon icon={faArrowDown} />
              </Button>
            </div>
          </TableCell>
        )}
        {/* Under a shared place in the order this cell comes first, but isn't the first column. */}
        <TableCell className={clsx(index !== undefined && !first && "first:!pl-4")}>
          <div className="flex items-center gap-3">
            <UserAvatar
              person={user}
              src={presenter.headshotUrl || user?.photoUrl}
              gravatar={user && gravatarFor(user)}
            />
            <div>
              <span className="font-medium">{name}</span>
              {partnersOf(userId).length > 0 ? (
                <Text>Presents with {partnersOf(userId).map(nameFor).join(", ")}</Text>
              ) : null}
            </div>
          </div>
        </TableCell>
        <TableCell>
          <Select
            aria-label={`Status of ${name}`}
            className="min-w-36"
            value={presenter.pipelineStatus}
            disabled={busy}
            onChange={(e) => {
              const status = e.target.value;
              if (status === "confirmed") {
                setConfirming({
                  name,
                  email: emailOf(userId),
                  userId,
                  deactivated: isDeactivated(userId),
                  proceed: () => setStatus(userId, status)
                });
              } else {
                setStatus(userId, status);
              }
            }}
          >
            {statuses.map((status) => (
              <option key={status} value={status}>
                {label(status)}
              </option>
            ))}
          </Select>
        </TableCell>
        <TableCell className="whitespace-normal">
          {organizersOf(presenter).length > 0 ? (
            <People userIds={organizersOf(presenter)} users={users} />
          ) : (
            "—"
          )}
        </TableCell>
        <TableCell className="whitespace-normal">
          <div className="min-w-36 space-y-1">
            {presenter.bio ? (
              <div
                className="rich-text line-clamp-3"
                dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(presenter.bio) }}
              />
            ) : (
              <Text>Bio missing</Text>
            )}
            <Text>Photo {presenter.photoSubmittedAt ? "submitted" : "missing"}</Text>
            {tasks.map((task) => (
              <p key={task.taskId} className="flex items-center gap-2">
                <span>{task.title}</span>
                <StatusBadge status={shownStatus(task)} />
              </p>
            ))}
          </div>
        </TableCell>
        <TableCell>
          <Dropdown>
            <DropdownButton plain aria-label={`Actions for ${name}`}>
              <Icon icon={faEllipsis} />
            </DropdownButton>
            <DropdownMenu anchor="bottom end">
              <DropdownItem
                onClick={() =>
                  setDetails({
                    userId,
                    programDisplayName: presenter.programDisplayName ?? name,
                    emceeNotes: presenter.emceeNotes ?? "",
                    internalNotes: presenter.internalNotes ?? "",
                    includeInProgram: presenter.includeInProgram,
                    organizerIds: organizersOf(presenter),
                    presentsWith: partnersOf(userId)[0] ?? ""
                  })
                }
              >
                <DropdownLabel>Details</DropdownLabel>
              </DropdownItem>
              {presenter.pipelineStatus === "confirmed" &&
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
              <DropdownItem disabled={busy} onClick={() => setRemoving(userId)}>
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
          <TableHeader>Organizers</TableHeader>
          <TableHeader>Materials and tasks</TableHeader>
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
        description="Confirmed presenters. Drag rows, or use the arrows, to set the running order."
        actions={
          <Button onClick={() => setAdding(true)}>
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

      <Panel title="Potential presenters" description="Still being asked.">
        {potential.length === 0 ? (
          <EmptyState icon={faUsers}>Nobody is waiting to be confirmed.</EmptyState>
        ) : (
          table(potential, false)
        )}
      </Panel>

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
        onSubmit={() => {
          if (form.pipelineStatus === "confirmed") {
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
            onChange={(e) => setForm({ ...form, userId: "", displayName: e.target.value })}
          />
        </Field>
        {adding && !form.userId ? (
          <Suggestions
            query={form.displayName}
            exclude={[...lineup, ...potential].map((presenter) => presenter.userId)}
            onPick={(entry) =>
              setForm({
                ...form,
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
                ...form,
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
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </Field>
        <Field>
          <Label>Status</Label>
          <Select
            value={form.pipelineStatus}
            onChange={(e) => setForm({ ...form, pipelineStatus: e.target.value })}
          >
            <option value="prospective">Prospective</option>
            <option value="invited">Invited</option>
            <option value="confirmed">Confirmed</option>
          </Select>
        </Field>
      </FormDialog>

      {adding ? null : confirmation}

      {viewing ? (
        <PresentationDialog
          eventId={eventId}
          userId={viewing}
          presentationId={presentationOf(viewing)}
          name={[viewing, ...partnersOf(viewing)].map(nameFor).join(", ")}
          onClose={() => setViewing(null)}
        />
      ) : null}

      <FormDialog
        open={details !== null}
        onClose={() => setDetails(null)}
        title={`Presenter details: ${details ? nameFor(details.userId) : ""}`}
        submitLabel="Save Details"
        busy={busy}
        onSubmit={() =>
          void change(async () => {
            const { userId, ...draft } = details!;
            const presented = partnersOf(userId)[0] ?? "";
            await patchPresenter({
              ...api,
              eventId,
              userId,
              body: {
                // Left as their own name, it follows their profile.
                programDisplayName:
                  draft.programDisplayName.trim() === nameFor(userId)
                    ? ""
                    : draft.programDisplayName,
                emceeNotes: draft.emceeNotes || undefined,
                internalNotes: draft.internalNotes || undefined,
                includeInProgram: draft.includeInProgram,
                organizerIds: draft.organizerIds,
                presentsWithUserId:
                  draft.presentsWith === presented ? undefined : draft.presentsWith
              }
            });
            setDetails(null);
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
                onChange={(e) => setDetails({ ...details, programDisplayName: e.target.value })}
              />
            </Field>
            <Field>
              <Label>Presents with</Label>
              <Select
                value={details.presentsWith}
                onChange={(e) => setDetails({ ...details, presentsWith: e.target.value })}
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
            <Fieldset>
              <Legend>Organizers recruiting them</Legend>
              <CheckboxGroup>
                {[...new Set([...organizerIds, ...details.organizerIds])].map((organizerId) => (
                  <CheckboxField key={organizerId}>
                    <Checkbox
                      checked={details.organizerIds.includes(organizerId)}
                      onChange={(checked) =>
                        setDetails({
                          ...details,
                          organizerIds: checked
                            ? [...details.organizerIds, organizerId]
                            : details.organizerIds.filter((id) => id !== organizerId)
                        })
                      }
                    />
                    <Label>{nameFor(organizerId)}</Label>
                  </CheckboxField>
                ))}
              </CheckboxGroup>
            </Fieldset>
            <CheckboxField>
              <Checkbox
                checked={details.includeInProgram}
                onChange={(includeInProgram) => setDetails({ ...details, includeInProgram })}
              />
              <Label>Include in public program</Label>
            </CheckboxField>
            <Field>
              <Label>Emcee Notes</Label>
              <Textarea
                value={details.emceeNotes}
                onChange={(e) => setDetails({ ...details, emceeNotes: e.target.value })}
              />
            </Field>
            <Field>
              <Label>Internal Notes</Label>
              <Textarea
                value={details.internalNotes}
                onChange={(e) => setDetails({ ...details, internalNotes: e.target.value })}
              />
            </Field>
          </>
        ) : null}
      </FormDialog>
    </div>
  );
}
