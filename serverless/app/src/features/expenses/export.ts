import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { ExpenseRecord } from "../domain/types";
import { isPrivateAssetValue, privateAssetKeyFromValue } from "../uploads/service";

export interface ExpenseExportFilters {
  eventId?: string;
  status?: string;
}

export function filterExpenses(
  expenses: ExpenseRecord[],
  filters: ExpenseExportFilters
): ExpenseRecord[] {
  return expenses.filter((expense) => {
    if (filters.eventId && expense.eventId !== filters.eventId) {
      return false;
    }
    if (filters.status && expense.status !== filters.status) {
      return false;
    }
    return true;
  });
}

function csvEscape(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

function formatAmount(amountCents: number, currency: string): string {
  return `${(amountCents / 100).toFixed(2)} ${currency}`;
}

export function buildExpensesCsv(
  expenses: ExpenseRecord[],
  displayNames: Record<string, string> = {}
): string {
  const header = [
    "expenseId",
    "occurredAt",
    "eventId",
    "merchant",
    "category",
    "amount",
    "currency",
    "amountCents",
    "status",
    "paidBy",
    "comment",
    "receiptUrl",
    "transferCount",
    "transferredCents",
    "lastTransferAt"
  ];

  const rows = expenses.map((expense) => {
    const transferredCents = expense.transfers.reduce(
      (sum, transfer) => sum + transfer.amountCents,
      0
    );
    const lastTransferAt = expense.transfers
      .map((transfer) => transfer.occurredAt)
      .sort()
      .at(-1);

    const paidBy = expense.paidByUserId
      ? (displayNames[expense.paidByUserId] ?? expense.paidByUserId)
      : "";

    return [
      expense.expenseId,
      expense.occurredAt,
      expense.eventId ?? "",
      expense.merchant ?? "",
      expense.category ?? "",
      (expense.amountCents / 100).toFixed(2),
      expense.currency,
      String(expense.amountCents),
      expense.status,
      paidBy,
      expense.comment ?? "",
      expense.receiptAssetUrl ?? "",
      String(expense.transfers.length),
      String(transferredCents),
      lastTransferAt ?? ""
    ];
  });

  return [header, ...rows].map((row) => row.map(csvEscape).join(",")).join("\r\n");
}

interface ReceiptFetcher {
  (url: string): Promise<{ contentType: string; bytes: Uint8Array } | undefined>;
}

let s3Client: S3Client | undefined;

async function fetchPrivateReceipt(
  key: string
): Promise<{ contentType: string; bytes: Uint8Array } | undefined> {
  const bucket = process.env.PRESENTER_UPLOADS_BUCKET_NAME;
  if (!bucket) {
    return undefined;
  }

  try {
    s3Client = s3Client ?? new S3Client({});
    const result = await s3Client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
    const bytes = await result.Body?.transformToByteArray();
    if (!bytes) {
      return undefined;
    }
    return { contentType: result.ContentType ?? "", bytes };
  } catch {
    return undefined;
  }
}

async function defaultReceiptFetcher(
  url: string
): Promise<{ contentType: string; bytes: Uint8Array } | undefined> {
  if (isPrivateAssetValue(url)) {
    return fetchPrivateReceipt(privateAssetKeyFromValue(url));
  }

  try {
    const response = await fetch(url);
    if (!response.ok) {
      return undefined;
    }
    const contentType = response.headers.get("content-type") ?? "";
    const bytes = new Uint8Array(await response.arrayBuffer());
    return { contentType, bytes };
  } catch {
    return undefined;
  }
}

function looksLike(contentType: string, url: string, needle: string, extensions: string[]): boolean {
  if (contentType.includes(needle)) {
    return true;
  }
  const path = url.split("?")[0]?.toLowerCase() ?? "";
  return extensions.some((extension) => path.endsWith(extension));
}

export async function buildExpensesPdf(
  expenses: ExpenseRecord[],
  options: {
    title?: string;
    displayNames?: Record<string, string>;
    fetchReceipt?: ReceiptFetcher;
  } = {}
): Promise<Uint8Array> {
  const fetchReceipt = options.fetchReceipt ?? defaultReceiptFetcher;
  const displayNames = options.displayNames ?? {};
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pageSize: [number, number] = [612, 792];
  const margin = 48;
  let page = pdf.addPage(pageSize);
  let cursorY = page.getHeight() - margin;

  const drawText = (text: string, options2: { size?: number; font?: typeof font; x?: number }) => {
    const size = options2.size ?? 10;
    if (cursorY < margin + size) {
      page = pdf.addPage(pageSize);
      cursorY = page.getHeight() - margin;
    }
    page.drawText(text, {
      x: options2.x ?? margin,
      y: cursorY,
      size,
      font: options2.font ?? font,
      color: rgb(0.1, 0.14, 0.19)
    });
    cursorY -= size + 6;
  };

  drawText(options.title ?? "Expense Report", { size: 18, font: bold });
  drawText(`Generated ${new Date().toISOString()}`, { size: 9 });
  cursorY -= 8;

  const totalCents = expenses.reduce((sum, expense) => sum + expense.amountCents, 0);
  drawText(
    `${expenses.length} expense(s), total ${(totalCents / 100).toFixed(2)}`,
    { size: 11, font: bold }
  );
  cursorY -= 6;

  for (const expense of expenses) {
    const paidBy = expense.paidByUserId
      ? (displayNames[expense.paidByUserId] ?? expense.paidByUserId)
      : "-";
    drawText(
      `${expense.occurredAt.slice(0, 10)}  ${expense.merchant ?? "Expense"}  ${formatAmount(
        expense.amountCents,
        expense.currency
      )}  [${expense.status}]`,
      { size: 10, font: bold }
    );
    drawText(
      `  event: ${expense.eventId ?? "-"}  category: ${expense.category ?? "-"}  paid by: ${paidBy}`,
      { size: 9 }
    );
    if (expense.comment) {
      drawText(`  note: ${expense.comment.slice(0, 160)}`, { size: 9 });
    }
    for (const transfer of expense.transfers) {
      drawText(
        `  transfer ${transfer.occurredAt.slice(0, 10)}: ${(transfer.amountCents / 100).toFixed(
          2
        )} to ${transfer.toUserId ? (displayNames[transfer.toUserId] ?? transfer.toUserId) : "-"}${
          transfer.note ? ` (${transfer.note})` : ""
        }`,
        { size: 9 }
      );
    }
    cursorY -= 4;
  }

  for (const expense of expenses) {
    if (!expense.receiptAssetUrl) {
      continue;
    }

    const receipt = await fetchReceipt(expense.receiptAssetUrl);
    const label = `Receipt: ${expense.merchant ?? expense.expenseId} (${formatAmount(
      expense.amountCents,
      expense.currency
    )})`;

    if (!receipt) {
      page = pdf.addPage(pageSize);
      cursorY = page.getHeight() - margin;
      drawText(label, { size: 12, font: bold });
      drawText(`Could not fetch receipt: ${expense.receiptAssetUrl}`, { size: 9 });
      continue;
    }

    if (looksLike(receipt.contentType, expense.receiptAssetUrl, "pdf", [".pdf"])) {
      try {
        const receiptPdf = await PDFDocument.load(receipt.bytes);
        const pages = await pdf.copyPages(receiptPdf, receiptPdf.getPageIndices());
        for (const copied of pages) {
          pdf.addPage(copied);
        }
      } catch {
        page = pdf.addPage(pageSize);
        cursorY = page.getHeight() - margin;
        drawText(label, { size: 12, font: bold });
        drawText("Receipt PDF could not be embedded.", { size: 9 });
      }
      continue;
    }

    let image;
    try {
      if (looksLike(receipt.contentType, expense.receiptAssetUrl, "png", [".png"])) {
        image = await pdf.embedPng(receipt.bytes);
      } else if (
        looksLike(receipt.contentType, expense.receiptAssetUrl, "jpeg", [".jpg", ".jpeg"])
      ) {
        image = await pdf.embedJpg(receipt.bytes);
      }
    } catch {
      image = undefined;
    }

    page = pdf.addPage(pageSize);
    cursorY = page.getHeight() - margin;
    drawText(label, { size: 12, font: bold });

    if (!image) {
      drawText(`Unsupported receipt format: ${expense.receiptAssetUrl}`, { size: 9 });
      continue;
    }

    const maxWidth = page.getWidth() - margin * 2;
    const maxHeight = cursorY - margin;
    const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
    const width = image.width * scale;
    const height = image.height * scale;
    page.drawImage(image, {
      x: margin,
      y: cursorY - height,
      width,
      height
    });
  }

  return pdf.save();
}
