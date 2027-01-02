import { faClockRotateLeft } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, Label } from "../components/catalyst/fieldset";
import { Input } from "../components/catalyst/input";
import { Select } from "../components/catalyst/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/catalyst/table";
import { EmptyState, Loaded, PageHeader, RowButton } from "../components/ui";
import { People } from "../components/People";
import { useToast } from "../components/toast";
import { useDirectory } from "../hooks/useDirectory";
import { useResource } from "../hooks/useResource";
import {
  listAudit,
  listEvents,
  listRecentAudit,
  listTaskTriggers,
  type AuditEntry
} from "../lib/api";
import { formatDateTime } from "../lib/dates";
import { label } from "../lib/format";
import { AuditEntryDialog } from "./audit/AuditEntryDialog";
import { AuditSummary } from "./audit/AuditSummary";

const entityTypes = [
  "User",
  "Event",
  "Grant",
  "Task",
  "Session",
  "PresenterOnEvent",
  "Proposal",
  "ProposalIntake",
  "TaskTrigger",
  "Venue",
  "Expense"
];

/** What a record was called when it changed, for those that had a name. */
function nameIn(entry: AuditEntry): string | undefined {
  const record = (entry.after ?? entry.before) as Record<string, unknown> | undefined;
  const name = record?.displayName ?? record?.name ?? record?.title ?? record?.merchant;
  return typeof name === "string" ? name : undefined;
}

export default function AuditPage() {
  const { api } = useSignedIn();
  const directory = useDirectory();
  const events = useResource(() => listEvents(api));
  const triggers = useResource(() => listTaskTriggers(api));
  const [params, setParams] = useSearchParams();
  const entityType = params.get("entityType") ?? "";
  const entityId = params.get("entityId") ?? "";
  const [draft, setDraft] = useState({ entityType, entityId });
  useEffect(() => setDraft({ entityType, entityId }), [entityType, entityId]);

  // Without a record chosen, the latest changes to anything.
  const entries = useResource(
    async (): Promise<{ entries: AuditEntry[]; next?: string }> => {
      if (!entityId) {
        return listRecentAudit(api);
      }
      const held = (await listAudit({ ...api, entityType, entityId })).entries;
      return { entries: held.sort((a, b) => b.timestamp.localeCompare(a.timestamp)) };
    },
    entityId ? `${entityType}/${entityId}` : ""
  );
  /** Pages asked for after the first, which belong to that first page only. */
  const [older, setOlder] = useState<{
    of: unknown;
    entries: AuditEntry[];
    next?: string;
  }>();
  const more = older && older.of === entries.data ? older : undefined;
  const shown = [...(entries.data?.entries ?? []), ...(more?.entries ?? [])];
  const next = more ? more.next : entries.data?.next;
  const [loadingOlder, setLoadingOlder] = useState(false);
  const toast = useToast();
  const showOlder = async () => {
    const of = entries.data;
    setLoadingOlder(true);
    try {
      const page = await listRecentAudit({ ...api, after: next });
      setOlder({ of, entries: [...(more?.entries ?? []), ...page.entries], next: page.next });
    } catch (error) {
      toast.error(error);
    }
    setLoadingOlder(false);
  };
  /** The entry open in full, by its place in the list. */
  const [viewing, setViewing] = useState<number | null>(null);
  useEffect(() => setViewing(null), [entityType, entityId]);
  const names = new Map([
    ...directory.users.map((user) => [user.userId, user.displayName] as const),
    ...(events.data?.events ?? []).map((event) => [event.eventId, event.name] as const)
  ]);

  // People and events can be picked by name; other records only by ID.
  const choices =
    draft.entityType === "User"
      ? directory.users.map((user) => ({ id: user.userId, name: user.displayName }))
      : draft.entityType === "Event"
        ? (events.data?.events ?? []).map((event) => ({ id: event.eventId, name: event.name }))
        : draft.entityType === "TaskTrigger"
          ? (triggers.data?.triggers ?? []).map((entry) => ({
              id: entry.triggerId,
              name: entry.title
            }))
          : null;

  return (
    <>
      <PageHeader title="Audit Log" />
      <form
        className="mb-8 flex flex-wrap items-end gap-4"
        onSubmit={(submitted) => {
          submitted.preventDefault();
          if (draft.entityType === entityType && draft.entityId === entityId) {
            void entries.reload();
          } else {
            setParams(draft);
          }
        }}
      >
        <Field className="w-52">
          <Label>Entity type</Label>
          <Select
            value={draft.entityType}
            onChange={(e) => {
              setDraft({ entityType: e.target.value, entityId: "" });
              if (!e.target.value) {
                setParams({});
              }
            }}
          >
            <option value="">All records</option>
            {(!draft.entityType || entityTypes.includes(draft.entityType)
              ? entityTypes
              : [...entityTypes, draft.entityType]
            ).map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        </Field>
        {draft.entityType ? (
          <>
            <Field className="w-full max-w-sm">
              <Label>{choices ? draft.entityType : "Entity ID"}</Label>
              {choices ? (
                <Select
                  value={draft.entityId}
                  onChange={(e) => setDraft({ ...draft, entityId: e.target.value })}
                >
                  <option value="">Select…</option>
                  {choices.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  value={draft.entityId}
                  onChange={(e) => setDraft({ ...draft, entityId: e.target.value })}
                />
              )}
            </Field>
            <Button type="submit" disabled={!draft.entityId}>
              Load Audit
            </Button>
          </>
        ) : null}
      </form>

      <Loaded resource={entries}>
        {() =>
          shown.length === 0 ? (
            <EmptyState icon={faClockRotateLeft}>
              {entityId ? "No history for this record." : "No changes in the last 60 days."}
            </EmptyState>
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeader>When</TableHeader>
                  {entityId ? null : <TableHeader>Record</TableHeader>}
                  <TableHeader>Action</TableHeader>
                  <TableHeader>Actor</TableHeader>
                  <TableHeader>Changes</TableHeader>
                  <TableHeader>
                    <span className="sr-only">Actions</span>
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {shown.map((entry, index) => (
                  <TableRow key={entry.auditId}>
                    <TableCell>{formatDateTime(entry.timestamp)}</TableCell>
                    {entityId ? null : (
                      <TableCell className="whitespace-normal">
                        <RowButton
                          onClick={() =>
                            setParams({
                              entityType: entry.entityType,
                              entityId: entry.entityId
                            })
                          }
                        >
                          {label(entry.entityType)}:{" "}
                          {names.get(entry.entityId) ?? nameIn(entry) ?? entry.entityId}
                        </RowButton>
                      </TableCell>
                    )}
                    <TableCell>{label(entry.action.replaceAll("-", " "))}</TableCell>
                    <TableCell>
                      <People userIds={[entry.actorUserId]} users={directory.users} />
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <AuditSummary entry={entry} names={names} />
                    </TableCell>
                    <TableCell className="text-right">
                      <RowButton
                        aria-label={`Details of ${entry.action}, ${formatDateTime(entry.timestamp)}`}
                        onClick={() => setViewing(index)}
                      >
                        Details
                      </RowButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        }
      </Loaded>
      {next ? (
        <Button outline className="mt-4" disabled={loadingOlder} onClick={() => void showOlder()}>
          Show older changes
        </Button>
      ) : null}
      {viewing !== null && shown[viewing] ? (
        <AuditEntryDialog
          entries={shown}
          index={viewing}
          names={names}
          onMove={setViewing}
          onClose={() => setViewing(null)}
        />
      ) : null}
    </>
  );
}
