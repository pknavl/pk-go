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
import { EmptyState, Loaded, PageHeader } from "../components/ui";
import { People } from "../components/People";
import { useDirectory } from "../hooks/useDirectory";
import { useResource } from "../hooks/useResource";
import { listAudit, listEvents } from "../lib/api";
import { formatDateTime } from "../lib/dates";
import { compactJson } from "../lib/format";

const entityTypes = ["User", "Event", "Grant", "Task", "Session", "PresenterOnEvent"];

export default function AuditPage() {
  const { api } = useSignedIn();
  const directory = useDirectory();
  const events = useResource(() => listEvents(api));
  const [params, setParams] = useSearchParams();
  const entityType = params.get("entityType") ?? "User";
  const entityId = params.get("entityId") ?? "";
  const [draft, setDraft] = useState({ entityType, entityId });
  useEffect(() => setDraft({ entityType, entityId }), [entityType, entityId]);

  const entries = useResource(
    async () =>
      entityId ? (await listAudit({ ...api, entityType, entityId })).entries : undefined,
    `${entityType}/${entityId}`
  );

  // People and events can be picked by name; other records only by ID.
  const choices =
    draft.entityType === "User"
      ? directory.users.map((user) => ({ id: user.userId, name: user.displayName }))
      : draft.entityType === "Event"
        ? (events.data?.events ?? []).map((event) => ({ id: event.eventId, name: event.name }))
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
            onChange={(e) => setDraft({ entityType: e.target.value, entityId: "" })}
          >
            {entityTypes.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </Select>
        </Field>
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
      </form>

      {!entityId ? (
        <EmptyState icon={faClockRotateLeft}>Choose a record to see its history.</EmptyState>
      ) : (
        <Loaded resource={entries}>
          {(list) =>
            !list || list.length === 0 ? (
              <EmptyState icon={faClockRotateLeft}>No history for this record.</EmptyState>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>When</TableHeader>
                    <TableHeader>Action</TableHeader>
                    <TableHeader>Actor</TableHeader>
                    <TableHeader>After</TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {list.map((entry) => (
                    <TableRow key={entry.auditId}>
                      <TableCell>{formatDateTime(entry.timestamp)}</TableCell>
                      <TableCell>{entry.action}</TableCell>
                      <TableCell>
                        <People userIds={[entry.actorUserId]} users={directory.users} />
                      </TableCell>
                      <TableCell className="font-mono text-xs break-all whitespace-normal">
                        {compactJson(entry.after)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </Loaded>
      )}
    </>
  );
}
