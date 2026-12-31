import { faChevronLeft, faChevronRight } from "@fortawesome/free-solid-svg-icons";
import { useEffect, useState } from "react";
import { Button } from "../../components/catalyst/button";
import { Checkbox, CheckboxField } from "../../components/catalyst/checkbox";
import { Label } from "../../components/catalyst/fieldset";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../../components/catalyst/table";
import { Text } from "../../components/catalyst/text";
import { Icon, InfoDialog } from "../../components/ui";
import type { AuditEntry } from "../../lib/api";
import { auditView, fieldLabel } from "../../lib/audit";
import { formatDateTime } from "../../lib/dates";
import { label } from "../../lib/format";
import { auditValue } from "./values";

const cell = "align-top break-words whitespace-normal";

/** One entry in full. The entries are newest first, and the arrows step through them. */
export function AuditEntryDialog({
  entries,
  index,
  names,
  onMove,
  onClose
}: {
  entries: AuditEntry[];
  index: number;
  names: Map<string, string>;
  onMove: (index: number) => void;
  onClose: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const entry = entries[index]!;
  const view = auditView(entry);
  const comparing = view.kind === "changes";
  const fields = view.fields.filter((field) => showAll || field.changed);
  const newer = index > 0;
  const older = index < entries.length - 1;

  useEffect(() => {
    const step = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && newer) {
        onMove(index - 1);
      } else if (event.key === "ArrowRight" && older) {
        onMove(index + 1);
      }
    };
    document.addEventListener("keydown", step);
    return () => document.removeEventListener("keydown", step);
  }, [index, newer, older, onMove]);

  return (
    <InfoDialog
      open
      onClose={onClose}
      size="3xl"
      title={label(entry.action.replaceAll("-", " "))}
      description={`${formatDateTime(entry.timestamp)} · ${auditValue(entry.actorUserId, names)} · ${index + 1} of ${entries.length}`}
      actions={
        <>
          <Button outline disabled={!newer} onClick={() => onMove(index - 1)}>
            <Icon icon={faChevronLeft} />
            Newer
          </Button>
          <Button outline disabled={!older} onClick={() => onMove(index + 1)}>
            Older
            <Icon icon={faChevronRight} />
          </Button>
        </>
      }
    >
      {fields.length === 0 ? (
        <Text>No changes recorded.</Text>
      ) : (
        <Table dense>
          <TableHead>
            <TableRow>
              <TableHeader>Field</TableHeader>
              {comparing ? <TableHeader>Before</TableHeader> : null}
              <TableHeader>{comparing ? "After" : "Value"}</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            {fields.map((field) => (
              <TableRow key={field.path}>
                <TableCell className={`${cell} font-medium`}>{fieldLabel(field.path)}</TableCell>
                {comparing ? (
                  <TableCell className={`${cell} text-zinc-500`}>
                    {auditValue(field.before, names)}
                  </TableCell>
                ) : null}
                <TableCell className={cell}>
                  {auditValue(
                    field.after === undefined && !comparing ? field.before : field.after,
                    names
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {comparing ? (
        <CheckboxField className="mt-4">
          <Checkbox checked={showAll} onChange={setShowAll} />
          <Label>Show unchanged fields</Label>
        </CheckboxField>
      ) : null}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-zinc-500">Raw data</summary>
        <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-zinc-950/5 p-3 text-xs dark:bg-white/5">
          {JSON.stringify({ before: entry.before, after: entry.after }, null, 2)}
        </pre>
      </details>
    </InfoDialog>
  );
}
