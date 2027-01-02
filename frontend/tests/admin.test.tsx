import "./support/mocks";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiMock from "./support/apiMock";
import { grant, renderApp, resetMocks, signInAs } from "./support/render";

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const press = async (name: string | RegExp) => {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
};

describe("organizer areas", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
  });

  describe("expenses", () => {
    async function open() {
      renderApp("/expenses");
      await screen.findByText("Print Shop");
    }

    it("records an expense against the latest event", async () => {
      await open();
      type("Merchant", "Staples");
      type("Amount", "42.00");
      await press("Record Expense");

      await waitFor(() =>
        expect(apiMock.createExpense).toHaveBeenCalledWith(
          expect.objectContaining({
            body: expect.objectContaining({
              merchant: "Staples",
              amountCents: 4200,
              eventId: "event-1"
            })
          })
        )
      );
    });

    it("records an expense with its uploaded receipt, then clears it", async () => {
      await open();
      const file = new File(["receipt"], "receipt.pdf", { type: "application/pdf" });
      fireEvent.change(screen.getByLabelText("Upload Receipt"), { target: { files: [file] } });
      await screen.findByText("Receipt attached");
      type("Amount", "8.50");
      await press("Record Expense");

      await waitFor(() =>
        expect(apiMock.createExpense).toHaveBeenCalledWith(
          expect.objectContaining({
            body: expect.objectContaining({
              receiptAssetUrl: "https://uploads.example.org/headshot.jpg"
            })
          })
        )
      );
      await waitFor(() => expect(screen.queryByText("Receipt attached")).not.toBeInTheDocument());
    });

    it("reimburses an expense", async () => {
      await open();
      await press("Reimburse…");
      await screen.findByRole("dialog", { name: "Reimburse expense" });
      type("Reimburse To", "presenter-1");
      type("Transfer Amount", "120.00");
      type("Transfer Note", "Paid back by check");
      await press("Confirm Reimbursement");

      await waitFor(() =>
        expect(apiMock.patchExpense).toHaveBeenCalledWith(
          expect.objectContaining({
            expenseId: "expense-existing",
            body: {
              status: "reimbursed",
              transfer: {
                toUserId: "presenter-1",
                amountCents: 12000,
                note: "Paid back by check"
              }
            }
          })
        )
      );
    });

    it("opens private receipts through the resolve endpoint", async () => {
      const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
      await open();
      await press("Open receipt");

      await waitFor(() =>
        expect(openSpy).toHaveBeenCalledWith(
          "https://signed.example.org/download",
          "_blank",
          "noopener,noreferrer"
        )
      );
      expect(apiMock.resolveAsset).toHaveBeenCalledWith(
        expect.objectContaining({
          value: "s3-private://private/presenter-assets/event-1/user-1/receipt/123-receipt.pdf"
        })
      );
      openSpy.mockRestore();
    });

    it("downloads exports", async () => {
      await open();
      await press("Export CSV");

      expect(await screen.findByText("Downloaded expenses-2026-07-11.csv")).toBeInTheDocument();
      expect(apiMock.fetchExpenseExport).toHaveBeenCalledWith(
        expect.objectContaining({ format: "csv" })
      );
    });
  });

  describe("public site", () => {
    const row = (number: number, from: string, to: string) => {
      type(`From, row ${number}`, from);
      type(`To, row ${number}`, to);
    };

    it("adds, edits and deletes redirects, leaving out empty rows", async () => {
      // As the API does: what is saved is what is read back.
      apiMock.putRedirects.mockImplementation((async ({ mappings }: { mappings: string }) => {
        apiMock.getRedirects.mockResolvedValue({ ok: true, mappings } as never);
        return { ok: true, count: mappings.split("\n").length };
      }) as any);
      renderApp("/site");
      expect(await screen.findByLabelText("From, row 1")).toHaveValue("/apply");
      await press("Add Redirect");
      await press("Add Redirect");
      row(3, "/slides ", " /about");
      fireEvent.click(screen.getByRole("checkbox", { name: "Temporary, row 3" }));
      await press("Save Redirects");

      await screen.findByText("Redirects saved: 2");
      expect(apiMock.putRedirects).toHaveBeenLastCalledWith(
        expect.objectContaining({
          mappings: "/apply -> https://forms.example.org/present 301\n/slides -> /about 302"
        })
      );
      expect(screen.queryByLabelText("From, row 3")).not.toBeInTheDocument();

      await press("Delete row 1");
      await press("Save Redirects");
      await waitFor(() =>
        expect(apiMock.putRedirects).toHaveBeenLastCalledWith(
          expect.objectContaining({ mappings: "/slides -> /about 302" })
        )
      );
    });

    it("points out duplicates and malformed addresses instead of saving", async () => {
      renderApp("/site");
      await screen.findByLabelText("From, row 1");
      await press("Add Redirect");
      row(2, "/apply/", "example.org");
      await press("Add Redirect");
      row(3, "tickets", "");
      await press("Save Redirects");

      expect(screen.getByText("This address is already listed above")).toBeInTheDocument();
      expect(screen.getByText(/^Use https/)).toBeInTheDocument();
      expect(screen.getByText(/^Use a path/)).toBeInTheDocument();
      expect(screen.getByText("Enter where it goes")).toBeInTheDocument();
      expect(apiMock.putRedirects).not.toHaveBeenCalled();
    });
  });
});
