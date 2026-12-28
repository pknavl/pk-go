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
import { gravatarFor, UserAvatar } from "../../components/UserAvatar";
import { useAction } from "../../hooks/useAction";
import {
  createPresenter,
  invitePresenter,
  patchPresenter,
  PresenterOnEventRecord,
  provisionPresenterTemplate,
  reorderPresenters,
  syncPresenterMailchimp
} from "../../lib/api";
import { formatDateTime } from "../../lib/dates";
import { label } from "../../lib/format";
import { sanitizeBioHtml } from "../../lib/sanitize";
import { useEventContext } from "./context";

const emptyPresenter = { email: "", displayName: "", pipelineStatus: "prospective" };
const laterStatuses = ["invited", "confirmed", "declined", "withdrew"];

function canInvite(presenter: PresenterOnEventRecord): boolean {
  return presenter.pipelineStatus !== "confirmed" && presenter.pipelineStatus !== "declined";
}

export function rosterOrder(presenters: PresenterOnEventRecord[]): PresenterOnEventRecord[] {
  return [...presenters].sort(
    (left, right) =>
      (left.orderIndex ?? "999").localeCompare(right.orderIndex ?? "999") ||
      left.userId.localeCompare(right.userId)
  );
}

export default function PresentersTab() {
  const { api } = useSignedIn();
  const { eventId, dashboard, users, nameFor, reload } = useEventContext();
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
  } | null>(null);
  const roster = rosterOrder(dashboard.presenters);

  const change = (action: () => Promise<string>) =>
    run(async () => {
      const message = await action();
      await reload();
      return message;
    });

  function move(userId: string, toIndex: number) {
    const ordered = roster.map((presenter) => presenter.userId);
    const fromIndex = ordered.indexOf(userId);
    if (fromIndex === -1 || toIndex < 0 || toIndex >= ordered.length || fromIndex === toIndex) {
      return;
    }

    ordered.splice(fromIndex, 1);
    ordered.splice(toIndex, 0, userId);
    void change(async () => {
      await reorderPresenters({ ...api, eventId, userIds: ordered });
      return "Presenter order updated";
    });
  }

  return (
    <Panel
      title="Presenter roster"
      description="Drag rows, or use the arrows, to set the program running order."
      actions={
        <Button onClick={() => setAdding(true)}>
          <Icon icon={faPlus} />
          Add presenter
        </Button>
      }
    >
      {roster.length === 0 ? (
        <EmptyState icon={faUsers}>No presenters on this event yet.</EmptyState>
      ) : (
        <Table>
          <TableHead>
            <TableRow>
              <TableHeader>Order</TableHeader>
              <TableHeader>Presenter</TableHeader>
              <TableHeader>Status</TableHeader>
              <TableHeader>Materials and tasks</TableHeader>
              <TableHeader>Mailchimp</TableHeader>
              <TableHeader>
                <span className="sr-only">Actions</span>
              </TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {roster.map((presenter, index) => {
              const { userId } = presenter;
              const name = nameFor(userId);
              const user = users.find((entry) => entry.userId === userId);
              const tasks = dashboard.tasks.filter((task) => task.subjectUserId === userId);
              const mailing = presenter.mailingListPreferences;

              return (
                <TableRow
                  key={userId}
                  data-testid={`roster-row-${userId}`}
                  draggable
                  onDragStart={() => setDragId(userId)}
                  onDragEnd={() => setDragId(null)}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={() => {
                    if (dragId) {
                      move(dragId, index);
                    }
                    setDragId(null);
                  }}
                  className={clsx(dragId === userId && "opacity-50")}
                >
                  <TableCell>
                    <div className="flex items-center gap-1">
                      <Icon icon={faGripVertical} className="cursor-grab text-zinc-400" />
                      <span className="w-5 text-center">{index + 1}</span>
                      <Button
                        plain
                        aria-label={`Move ${name} up`}
                        disabled={busy || index === 0}
                        onClick={() => move(userId, index - 1)}
                      >
                        <Icon icon={faArrowUp} />
                      </Button>
                      <Button
                        plain
                        aria-label={`Move ${name} down`}
                        disabled={busy || index === roster.length - 1}
                        onClick={() => move(userId, index + 1)}
                      >
                        <Icon icon={faArrowDown} />
                      </Button>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        src={presenter.headshotUrl || user?.photoUrl}
                        gravatar={user && gravatarFor(user)}
                      />
                      <span className="font-medium">{name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Select
                      aria-label={`Status of ${name}`}
                      className="min-w-36"
                      value={presenter.pipelineStatus}
                      disabled={busy}
                      onChange={(e) => {
                        const pipelineStatus = e.target.value;
                        void change(async () => {
                          await patchPresenter({
                            ...api,
                            eventId,
                            userId,
                            body: { pipelineStatus }
                          });
                          return `Presenter updated: ${name}`;
                        });
                      }}
                    >
                      {[...new Set([presenter.pipelineStatus, ...laterStatuses])].map((status) => (
                        <option key={status} value={status}>
                          {label(status)}
                        </option>
                      ))}
                    </Select>
                  </TableCell>
                  <TableCell className="whitespace-normal">
                    <div className="min-w-56 space-y-1">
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
                          <StatusBadge status={task.status} />
                        </p>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    {!mailing ? (
                      <span className="text-zinc-500">No opt-ins</span>
                    ) : mailing.lastError ? (
                      <span className="text-red-600" title={mailing.lastError}>
                        Sync error
                      </span>
                    ) : mailing.syncedAt ? (
                      <span className="text-zinc-500">
                        Synced {formatDateTime(mailing.syncedAt)}
                      </span>
                    ) : (
                      <span className="text-zinc-500">Not synced</span>
                    )}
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
                              programDisplayName: presenter.programDisplayName ?? "",
                              emceeNotes: presenter.emceeNotes ?? "",
                              internalNotes: presenter.internalNotes ?? "",
                              includeInProgram: presenter.includeInProgram
                            })
                          }
                        >
                          <DropdownLabel>Details</DropdownLabel>
                        </DropdownItem>
                        {canInvite(presenter) ? (
                          <DropdownItem
                            disabled={busy}
                            onClick={() =>
                              void change(async () => {
                                const result = await invitePresenter({ ...api, eventId, userId });
                                return result.invitationSent
                                  ? `Presenter invited: ${name}`
                                  : `Presenter invitation recorded: ${name}`;
                              })
                            }
                          >
                            <DropdownLabel>
                              {presenter.pipelineStatus === "invited"
                                ? "Resend Invite"
                                : "Send Invite"}
                            </DropdownLabel>
                          </DropdownItem>
                        ) : null}
                        <DropdownItem
                          disabled={busy}
                          onClick={() =>
                            void change(async () => {
                              const result = await provisionPresenterTemplate({
                                ...api,
                                eventId,
                                userId
                              });
                              const file = result.presenter.oneDriveTemplateFileName ?? name;
                              return result.notificationQueued
                                ? `PowerPoint template created and presenter notified: ${file}`
                                : `PowerPoint template created (notification will follow once the presenter is onboarded): ${file}`;
                            })
                          }
                        >
                          <DropdownLabel>
                            {presenter.oneDriveTemplateUrl
                              ? "Recreate PPT Template"
                              : "Create PPT Template"}
                          </DropdownLabel>
                        </DropdownItem>
                        {presenter.oneDriveTemplateUrl ? (
                          <DropdownItem
                            href={presenter.oneDriveTemplateUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <DropdownLabel>Open PPT template</DropdownLabel>
                          </DropdownItem>
                        ) : null}
                        {mailing ? (
                          <DropdownItem
                            disabled={busy}
                            onClick={() =>
                              void change(async () => {
                                const result = await syncPresenterMailchimp({
                                  ...api,
                                  eventId,
                                  userId
                                });
                                const failure = result.presenter.mailingListPreferences?.lastError;
                                if (result.skippedReason) {
                                  return `Mailchimp sync skipped: ${result.skippedReason}`;
                                }
                                if (failure) {
                                  throw new Error(`Mailchimp sync failed: ${failure}`);
                                }
                                return `Mailchimp sync completed for ${name}`;
                              })
                            }
                          >
                            <DropdownLabel>Retry Sync</DropdownLabel>
                          </DropdownItem>
                        ) : null}
                      </DropdownMenu>
                    </Dropdown>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}

      <FormDialog
        open={adding}
        onClose={() => setAdding(false)}
        title="Add presenter"
        submitLabel="Attach Presenter"
        busy={busy}
        onSubmit={() =>
          void change(async () => {
            const result = await createPresenter({
              ...api,
              eventId,
              body: {
                email: form.email,
                displayName: form.displayName || undefined,
                pipelineStatus: form.pipelineStatus
              }
            });
            setForm(emptyPresenter);
            setAdding(false);
            return result.presenter.pipelineStatus === "invited"
              ? `Presenter invited: ${result.user.email ?? result.user.displayName}`
              : `Presenter attached: ${result.user.displayName}`;
          })
        }
      >
        <Field>
          <Label>Email</Label>
          <Input
            type="email"
            required
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </Field>
        <Field>
          <Label>Display Name</Label>
          <Input
            value={form.displayName}
            onChange={(e) => setForm({ ...form, displayName: e.target.value })}
          />
        </Field>
        <Field>
          <Label>Pipeline status</Label>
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

      <FormDialog
        open={details !== null}
        onClose={() => setDetails(null)}
        title={`Presenter details: ${details ? nameFor(details.userId) : ""}`}
        submitLabel="Save Details"
        busy={busy}
        onSubmit={() =>
          void change(async () => {
            const { userId, ...draft } = details!;
            await patchPresenter({
              ...api,
              eventId,
              userId,
              body: {
                programDisplayName: draft.programDisplayName,
                emceeNotes: draft.emceeNotes || undefined,
                internalNotes: draft.internalNotes || undefined,
                includeInProgram: draft.includeInProgram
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
                placeholder={nameFor(details.userId)}
                value={details.programDisplayName}
                onChange={(e) => setDetails({ ...details, programDisplayName: e.target.value })}
              />
            </Field>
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
    </Panel>
  );
}
