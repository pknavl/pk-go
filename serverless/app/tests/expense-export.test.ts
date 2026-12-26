import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  buildExpensesCsv,
  buildExpensesPdf,
  filterExpenses
} from "../src/features/expenses/export";
import type { ExpenseRecord } from "../src/features/domain/types";

function makeExpense(overrides: Partial<ExpenseRecord> = {}): ExpenseRecord {
  return {
    expenseId: "expense-1",
    amountCents: 4200,
    currency: "USD",
    status: "submitted",
    occurredAt: "2026-07-01T00:00:00.000Z",
    transfers: [],
    createdAt: "2026-07-01T00:00:00.000Z",
    createdBy: "user-1",
    updatedAt: "2026-07-01T00:00:00.000Z",
    ...overrides
  };
}

describe("expense export", () => {
  it("filters expenses by event and status", () => {
    const expenses = [
      makeExpense({ expenseId: "e1", eventId: "event-1", status: "submitted" }),
      makeExpense({ expenseId: "e2", eventId: "event-2", status: "paid" }),
      makeExpense({ expenseId: "e3", eventId: "event-1", status: "paid" })
    ];

    expect(filterExpenses(expenses, {}).map((e) => e.expenseId)).toEqual(["e1", "e2", "e3"]);
    expect(filterExpenses(expenses, { eventId: "event-1" }).map((e) => e.expenseId)).toEqual([
      "e1",
      "e3"
    ]);
    expect(
      filterExpenses(expenses, { eventId: "event-1", status: "paid" }).map((e) => e.expenseId)
    ).toEqual(["e3"]);
  });

  it("builds CSV with headers, escaping, and transfer rollups", () => {
    const csv = buildExpensesCsv(
      [
        makeExpense({
          expenseId: "e1",
          merchant: 'Say "Cheese", LLC',
          comment: "line1\nline2",
          paidByUserId: "user-2",
          transfers: [
            {
              transferId: "t1",
              toUserId: "user-2",
              amountCents: 4200,
              occurredAt: "2026-07-02T00:00:00.000Z",
              recordedBy: "user-1"
            }
          ]
        })
      ],
      { "user-2": "Pat Presenter" }
    );

    const lines = csv.split("\r\n");
    expect(lines[0]).toContain("expenseId,occurredAt,eventId,merchant");
    expect(lines[1]).toContain('"Say ""Cheese"", LLC"');
    expect(lines[1]).toContain('"line1\nline2"');
    expect(lines[1]).toContain("Pat Presenter");
    expect(lines[0]).not.toMatch(/cents/i);
    expect(lines[1]).toContain(",42.00,USD,");
    expect(lines[1]).toContain(",1,42.00,");
    expect(lines[1]).toContain("2026-07-02T00:00:00.000Z");
  });

  it("builds a combined PDF including receipt pages", async () => {
    const receiptPdf = await PDFDocument.create();
    receiptPdf.addPage([612, 792]);
    receiptPdf.addPage([612, 792]);
    const receiptBytes = await receiptPdf.save();

    const bytes = await buildExpensesPdf(
      [
        makeExpense({ expenseId: "e1", merchant: "Staples" }),
        makeExpense({
          expenseId: "e2",
          merchant: "Print Shop",
          receiptAssetUrl: "https://uploads.example.org/receipt.pdf"
        })
      ],
      {
        fetchReceipt: async () => ({
          contentType: "application/pdf",
          bytes: new Uint8Array(receiptBytes)
        })
      }
    );

    const merged = await PDFDocument.load(bytes);
    // 1 summary page + 2 pages from the receipt PDF
    expect(merged.getPageCount()).toBe(3);
  });

  it("adds a note page when a receipt cannot be fetched", async () => {
    const bytes = await buildExpensesPdf(
      [
        makeExpense({
          expenseId: "e1",
          receiptAssetUrl: "https://uploads.example.org/missing.jpg"
        })
      ],
      {
        fetchReceipt: async () => undefined
      }
    );

    const merged = await PDFDocument.load(bytes);
    expect(merged.getPageCount()).toBe(2);
  });
});
