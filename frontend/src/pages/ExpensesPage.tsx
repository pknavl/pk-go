import { faFileCsv, faFilePdf, faReceipt } from "@fortawesome/free-solid-svg-icons";
import { useState } from "react";
import { useSignedIn } from "../auth/AuthContext";
import { Button } from "../components/catalyst/button";
import { Field, FieldGroup, Label } from "../components/catalyst/fieldset";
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
import { Text } from "../components/catalyst/text";
import { Textarea } from "../components/catalyst/textarea";
import {
  EmptyState,
  FileField,
  FormDialog,
  Icon,
  Loaded,
  PageHeader,
  Panel,
  StatusBadge
} from "../components/ui";
import { useAction } from "../hooks/useAction";
import { People } from "../components/People";
import { useDirectory } from "../hooks/useDirectory";
import { useResource } from "../hooks/useResource";
import {
  createExpense,
  ExpenseRecord,
  fetchExpenseExport,
  isPrivateAssetValue,
  listEvents,
  listExpenses,
  patchExpense,
  resolveAsset
} from "../lib/api";
import { formatDate } from "../lib/dates";
import { AMOUNT_PATTERN, formatAmount, parseAmount } from "../lib/money";
import { uploadPresenterAsset } from "../lib/uploads";

const emptyExpense = {
  // null until the user chooses, meaning "the latest event".
  eventId: null as string | null,
  paidByUserId: "",
  merchant: "",
  category: "",
  amount: "",
  status: "submitted",
  comment: "",
  receiptAssetUrl: ""
};

interface Reimbursement {
  expenseId: string;
  toUserId: string;
  amount: string;
  note: string;
}

export default function ExpensesPage() {
  const { api } = useSignedIn();
  const directory = useDirectory();
  const resource = useResource(async () => {
    const [{ expenses }, { events }] = await Promise.all([listExpenses(api), listEvents(api)]);
    return { expenses, events };
  });
  const { busy, run } = useAction();
  const [form, setForm] = useState(emptyExpense);
  // The file input is uncontrolled; remounting it is how it gets cleared.
  const [fileKey, setFileKey] = useState(0);
  const [reimbursement, setReimbursement] = useState<Reimbursement | null>(null);
  const set = (change: Partial<typeof emptyExpense>) =>
    setForm((current) => ({ ...current, ...change }));

  const events = resource.data?.events ?? [];
  const latest = [...events].sort((a, b) => b.date.localeCompare(a.date))[0];
  const eventId = form.eventId ?? latest?.eventId ?? "";
  const payable = directory.users.filter((user) => !user.archivedAt && user.status !== "contact");
  const userOptions = payable.map((user) => (
    <option key={user.userId} value={user.userId}>
      {user.displayName}
    </option>
  ));
  const eventName = (id?: string) =>
    events.find((event) => event.eventId === id)?.name ?? id ?? "—";

  const update = (expense: ExpenseRecord, body: Record<string, unknown>) =>
    run(async () => {
      await patchExpense({ ...api, expenseId: expense.expenseId, body });
      await resource.reload();
      return "Expense updated";
    });

  const download = (format: "csv" | "pdf") =>
    void run(async () => {
      const { blob, fileName } = await fetchExpenseExport({ ...api, format });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      return `Downloaded ${fileName}`;
    });

  const openReceipt = (value: string) =>
    void run(async () => {
      const { url } = await resolveAsset({ ...api, value });
      window.open(url, "_blank", "noopener,noreferrer");
    });

  return (
    <>
      <PageHeader title="Expenses">
        <Button outline disabled={busy} onClick={() => download("csv")}>
          <Icon icon={faFileCsv} />
          Export CSV
        </Button>
        <Button outline disabled={busy} onClick={() => download("pdf")}>
          <Icon icon={faFilePdf} />
          Export PDF (with receipts)
        </Button>
      </PageHeader>

      <div className="space-y-6">
        <Panel title="Record an expense">
          <form
            onSubmit={(submitted) => {
              submitted.preventDefault();
              const amountCents = parseAmount(form.amount);
              if (amountCents === undefined) {
                return;
              }

              void run(async () => {
                await createExpense({
                  ...api,
                  body: {
                    eventId: eventId || undefined,
                    paidByUserId: form.paidByUserId || undefined,
                    merchant: form.merchant || undefined,
                    category: form.category || undefined,
                    amountCents,
                    currency: "USD",
                    status: form.status,
                    comment: form.comment || undefined,
                    receiptAssetUrl: form.receiptAssetUrl || undefined
                  }
                });
                setForm(emptyExpense);
                setFileKey((key) => key + 1);
                await resource.reload();
                return "Expense recorded";
              });
            }}
          >
            <FieldGroup>
              <div className="grid gap-6 sm:grid-cols-2">
                <Field>
                  <Label>Event</Label>
                  <Select value={eventId} onChange={(e) => set({ eventId: e.target.value })}>
                    <option value="">No event</option>
                    {events.map((event) => (
                      <option key={event.eventId} value={event.eventId}>
                        {event.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field>
                  <Label>Paid By</Label>
                  <Select
                    value={form.paidByUserId}
                    onChange={(e) => set({ paidByUserId: e.target.value })}
                  >
                    <option value="">Select…</option>
                    {userOptions}
                  </Select>
                </Field>
                <Field>
                  <Label>Merchant</Label>
                  <Input
                    value={form.merchant}
                    onChange={(e) => set({ merchant: e.target.value })}
                  />
                </Field>
                <Field>
                  <Label>Category</Label>
                  <Input
                    value={form.category}
                    onChange={(e) => set({ category: e.target.value })}
                  />
                </Field>
                <Field>
                  <Label>Amount</Label>
                  <Input
                    inputMode="decimal"
                    placeholder="0.00"
                    pattern={AMOUNT_PATTERN}
                    title="An amount such as 42.50"
                    required
                    value={form.amount}
                    onChange={(e) => set({ amount: e.target.value })}
                  />
                </Field>
                <Field>
                  <Label>Status</Label>
                  <Select value={form.status} onChange={(e) => set({ status: e.target.value })}>
                    <option value="submitted">Submitted</option>
                    <option value="paid">Paid</option>
                    <option value="reimbursed">Reimbursed</option>
                  </Select>
                </Field>
              </div>
              <Field>
                <Label>Comment</Label>
                <Textarea value={form.comment} onChange={(e) => set({ comment: e.target.value })} />
              </Field>
              <FileField
                label="Upload Receipt"
                accept="image/*,application/pdf"
                inputKey={fileKey}
                disabled={busy}
                onFile={(file) =>
                  void run(async () => {
                    const uploaded = await uploadPresenterAsset({
                      ...api,
                      eventId: eventId || "shared",
                      assetKind: "receipt",
                      file
                    });
                    set({ receiptAssetUrl: uploaded.assetUrl });
                    return "Receipt uploaded";
                  })
                }
              />
              {form.receiptAssetUrl ? <Text>Receipt attached</Text> : null}
              <Button type="submit" disabled={busy}>
                Record Expense
              </Button>
            </FieldGroup>
          </form>
        </Panel>

        <Loaded resource={resource}>
          {({ expenses }) =>
            expenses.length === 0 ? (
              <EmptyState icon={faReceipt}>No expenses recorded yet.</EmptyState>
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeader>Expense</TableHeader>
                    <TableHeader>Amount</TableHeader>
                    <TableHeader>Paid by</TableHeader>
                    <TableHeader>Status</TableHeader>
                    <TableHeader>
                      <span className="sr-only">Actions</span>
                    </TableHeader>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {expenses.map((expense) => (
                    <TableRow key={expense.expenseId}>
                      <TableCell className="whitespace-normal">
                        <p className="font-medium">{expense.merchant ?? "Expense"}</p>
                        <p className="text-zinc-500">
                          {eventName(expense.eventId)} · {formatDate(expense.occurredAt)}
                        </p>
                        <p className="text-zinc-500">{expense.comment ?? "No comment"}</p>
                        {expense.transfers.map((transfer) => (
                          <p key={transfer.transferId} className="text-zinc-500">
                            {formatDate(transfer.occurredAt)}: {formatAmount(transfer.amountCents)}{" "}
                            to {transfer.toUserId ? directory.nameFor(transfer.toUserId) : "—"}
                            {transfer.note ? ` · ${transfer.note}` : ""}
                          </p>
                        ))}
                      </TableCell>
                      <TableCell>
                        {formatAmount(expense.amountCents)} {expense.currency}
                      </TableCell>
                      <TableCell>
                        {expense.paidByUserId ? (
                          <People userIds={[expense.paidByUserId]} users={directory.users} />
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={expense.status} />
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap justify-end gap-1">
                          {expense.receiptAssetUrl ? (
                            isPrivateAssetValue(expense.receiptAssetUrl) ? (
                              <Button
                                plain
                                disabled={busy}
                                onClick={() => openReceipt(expense.receiptAssetUrl!)}
                              >
                                Open receipt
                              </Button>
                            ) : (
                              <Button
                                plain
                                href={expense.receiptAssetUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Open receipt
                              </Button>
                            )
                          ) : null}
                          <Button
                            plain
                            disabled={busy}
                            onClick={() => void update(expense, { status: "paid" })}
                          >
                            Mark Paid
                          </Button>
                          <Button
                            plain
                            onClick={() =>
                              setReimbursement({
                                expenseId: expense.expenseId,
                                toUserId: expense.paidByUserId ?? "",
                                amount: formatAmount(expense.amountCents),
                                note: ""
                              })
                            }
                          >
                            Reimburse…
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </Loaded>
      </div>

      <FormDialog
        open={reimbursement !== null}
        onClose={() => setReimbursement(null)}
        title="Reimburse expense"
        submitLabel="Confirm Reimbursement"
        busy={busy}
        onSubmit={() => {
          const draft = reimbursement!;
          const amountCents = parseAmount(draft.amount);
          const expense = resource.data?.expenses.find((e) => e.expenseId === draft.expenseId);
          if (amountCents === undefined || !expense) {
            return;
          }

          void update(expense, {
            status: "reimbursed",
            transfer: { toUserId: draft.toUserId, amountCents, note: draft.note || undefined }
          }).then((saved) => saved && setReimbursement(null));
        }}
      >
        {reimbursement ? (
          <>
            <Field>
              <Label>Reimburse To</Label>
              <Select
                required
                value={reimbursement.toUserId}
                onChange={(e) => setReimbursement({ ...reimbursement, toUserId: e.target.value })}
              >
                <option value="">Select…</option>
                {userOptions}
              </Select>
            </Field>
            <Field>
              <Label>Transfer Amount</Label>
              <Input
                inputMode="decimal"
                placeholder="0.00"
                pattern={AMOUNT_PATTERN}
                required
                value={reimbursement.amount}
                onChange={(e) => setReimbursement({ ...reimbursement, amount: e.target.value })}
              />
            </Field>
            <Field>
              <Label>Transfer Note</Label>
              <Input
                value={reimbursement.note}
                onChange={(e) => setReimbursement({ ...reimbursement, note: e.target.value })}
              />
            </Field>
          </>
        ) : null}
      </FormDialog>
    </>
  );
}
