import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import apiMock from "./support/apiMock";
import { grant, heading, renderApp, resetMocks, signInAs } from "./support/render";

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
    it("adds, deactivates and removes sponsors", async () => {
      renderApp("/site");
      await screen.findByRole("cell", { name: "Grey Eagle" });
      type("Sponsor Name", "New Sponsor Co");
      await press("Add Sponsor");
      await screen.findByText("Sponsor added");
      await press("Deactivate");
      await screen.findByText("Sponsor deactivated: Grey Eagle");
      await press("Remove");

      await waitFor(() => expect(apiMock.deleteSponsor).toHaveBeenCalled());
      expect(apiMock.createSponsor).toHaveBeenCalledWith(
        expect.objectContaining({ body: expect.objectContaining({ name: "New Sponsor Co" }) })
      );
      expect(apiMock.patchSponsor).toHaveBeenCalledWith(
        expect.objectContaining({ body: { active: false } })
      );
    });

    it("starts from the saved page and saves another", async () => {
      renderApp("/site");
      expect(await screen.findByLabelText("Body HTML")).toHaveValue("<p>20x20</p>");
      type("Page", "attend");
      expect(screen.getByLabelText("Body HTML")).toHaveValue("");
      type("Page Title", "Attend PKN");
      type("Body HTML", "<p>Get tickets early.</p>");
      fireEvent.click(screen.getByRole("checkbox", { name: "Published" }));
      await press("Save Page");

      await waitFor(() =>
        expect(apiMock.putSitePage).toHaveBeenCalledWith(
          expect.objectContaining({
            pageId: "attend",
            body: expect.objectContaining({
              title: "Attend PKN",
              bodyHtml: "<p>Get tickets early.</p>",
              published: true
            })
          })
        )
      );
    });
  });

  describe("users and audit", () => {
    const pat = {
      userId: "presenter-1",
      displayName: "Pat Presenter",
      email: "pat@example.org",
      status: "active"
    };

    beforeEach(() => {
      apiMock.getUser.mockResolvedValue({
        ok: true,
        user: pat,
        grants: [grant("presenter")]
      } as any);
    });

    it("switches Slack on for someone who is not an organizer", async () => {
      renderApp("/users/presenter-1");
      fireEvent.click(await screen.findByRole("checkbox", { name: "Allow Slack linking" }));

      await waitFor(() =>
        expect(apiMock.setSlackAccess).toHaveBeenCalledWith(
          expect.objectContaining({ userId: "presenter-1", enabled: true })
        )
      );
      expect(screen.queryByLabelText("Slack member ID")).not.toBeInTheDocument();
    });

    it("lets an admin enter a member ID", async () => {
      await signInAs([grant("admin")]);
      apiMock.getUser.mockResolvedValue({
        ok: true,
        user: { ...pat, slackEnabled: true },
        grants: [grant("presenter")]
      } as any);
      renderApp("/users/presenter-1");
      await screen.findByLabelText("Slack member ID");
      type("Slack member ID", "U123ABC");
      await press("Save Member ID");

      await waitFor(() =>
        expect(apiMock.linkUserSlack).toHaveBeenCalledWith(
          expect.objectContaining({ userId: "presenter-1", slackUserId: "U123ABC" })
        )
      );
    });

    it("searches the directory and opens a user", async () => {
      renderApp("/users");
      await screen.findAllByRole("link", { name: "Alex Organizer" });
      type("Search", "pat");
      expect(screen.queryByRole("link", { name: "Alex Organizer" })).not.toBeInTheDocument();
      fireEvent.click(screen.getAllByRole("link", { name: "Pat Presenter" })[0]!);

      expect(await heading("Pat Presenter")).toBeInTheDocument();
    });

    const signedUp = () =>
      apiMock.getUser.mockResolvedValue({
        ok: true,
        user: { ...pat, authSubject: "sub-1" },
        grants: []
      } as any);

    it("creates a user", async () => {
      renderApp("/users");
      await press("New user");
      const form = within(await screen.findByRole("dialog", { name: "New user" }));
      fireEvent.change(form.getByLabelText("Display Name"), { target: { value: "Sam" } });
      fireEvent.click(form.getByRole("button", { name: "Create User" }));

      await waitFor(() =>
        expect(apiMock.createUser).toHaveBeenCalledWith(
          expect.objectContaining({ body: expect.objectContaining({ displayName: "Sam" }) })
        )
      );
    });

    it("manages the account", async () => {
      apiMock.inviteUser.mockResolvedValue({ ok: true, user: pat, invitationSent: true } as any);
      renderApp("/users/presenter-1");
      await press("Send Invite");
      await screen.findByText("Invitation sent to pat@example.org");
      expect(apiMock.inviteUser).toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Send Password Reset" })).not.toBeInTheDocument();
    });

    it("sends a password reset to someone who has signed in", async () => {
      signedUp();
      renderApp("/users/presenter-1");
      await press("Send Password Reset");

      await waitFor(() => expect(apiMock.resetUserPassword).toHaveBeenCalled());
      expect(screen.queryByRole("button", { name: /Invite/ })).not.toBeInTheDocument();
    });

    it("leaves another organizer's account and access to admins", async () => {
      apiMock.getUser.mockResolvedValue({
        ok: true,
        user: pat,
        grants: [grant("organizer")]
      } as any);
      renderApp("/users/presenter-1");

      await screen.findByText(/Only an admin can change/);
      for (const name of [/Invite/, /Revoke/, "Issue Grant", "Change Email"]) {
        expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
      }
    });

    it("offers organizers neither deactivation nor archiving of an active user", async () => {
      renderApp("/users/presenter-1");
      await screen.findByRole("button", { name: "Send Invite" });
      expect(screen.queryByRole("button", { name: "Deactivate" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Archive" })).not.toBeInTheDocument();
    });

    it("lets an admin deactivate after confirming", async () => {
      const me = await apiMock.getMe();
      apiMock.getMe.mockResolvedValue({
        ...me,
        grants: [{ ...me.grants[0]!, role: "admin" }]
      } as any);
      renderApp("/users/presenter-1");
      await press("Deactivate");
      await press("Deactivate User");

      await waitFor(() =>
        expect(apiMock.deactivateUser).toHaveBeenCalledWith(
          expect.objectContaining({ userId: "presenter-1" })
        )
      );
    });

    it("lets organizers archive a contact", async () => {
      apiMock.getUser.mockResolvedValue({
        ok: true,
        user: { ...pat, status: "contact" },
        grants: []
      } as any);
      renderApp("/users/presenter-1");
      await press("Archive");

      await waitFor(() => expect(apiMock.archiveUser).toHaveBeenCalled());
    });

    it("lets only an admin change the email of an active account", async () => {
      signedUp();
      const organizerView = renderApp("/users/presenter-1");
      await screen.findByRole("button", { name: "Send Password Reset" });
      expect(screen.queryByRole("button", { name: "Change Email" })).not.toBeInTheDocument();
      organizerView.unmount();

      await signInAs([grant("admin")]);
      renderApp("/users/presenter-1");
      await press("Change Email");
      const form = within(await screen.findByRole("dialog", { name: "Change email" }));
      fireEvent.change(form.getByLabelText("New email"), { target: { value: "New@Example.org" } });
      fireEvent.click(form.getByRole("button", { name: "Save Email" }));

      expect(await screen.findByText(/now signs in with new@example.org/)).toBeInTheDocument();
      expect(apiMock.changeUserEmail).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "presenter-1", email: "new@example.org" })
      );
    });

    it("issues a grant that lasts through its expiry date", async () => {
      renderApp("/users/presenter-1");
      await screen.findByLabelText("Kind");
      type("Kind", "event");
      type("Expires on", "2026-09-01");
      await press("Issue Grant");

      await waitFor(() =>
        expect(apiMock.issueGrant).toHaveBeenCalledWith(
          expect.objectContaining({
            userId: "presenter-1",
            body: {
              kind: "event",
              role: "presenter",
              eventId: "event-1",
              expiresAt: "2026-09-01T23:59:59.999Z"
            }
          })
        )
      );
    });

    it("revokes a grant and adds a note", async () => {
      renderApp("/users/presenter-1");
      await press("Revoke presenter grant");
      await screen.findByText("Grant revoked");
      type("Note", "Great speaker");
      await press("Add Comment");

      await waitFor(() =>
        expect(apiMock.addUserComment).toHaveBeenCalledWith(
          expect.objectContaining({
            body: { body: "Great speaker", visibility: "organizer_only" }
          })
        )
      );
      expect(apiMock.revokeGrant).toHaveBeenCalledWith(
        expect.objectContaining({ grantId: "event:event-1:presenter" })
      );
    });

    it("shows the history linked from a user", async () => {
      apiMock.listAudit.mockResolvedValue({
        ok: true,
        entries: [
          {
            auditId: "a1",
            actorUserId: "user-1",
            action: "invite",
            timestamp: "2026-01-01T12:00:00.000Z"
          }
        ]
      } as any);
      renderApp("/users/presenter-1");
      fireEvent.click(await screen.findByRole("link", { name: "View audit log" }));

      expect(await screen.findByRole("cell", { name: "Invite" })).toBeInTheDocument();
      expect(
        within(screen.getByRole("table")).getByRole("button", { name: "Alex Organizer" })
      ).toBeInTheDocument();
      expect(apiMock.listAudit).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: "User", entityId: "presenter-1" })
      );
    });

    it("opens an entry in full and steps to older and newer ones", async () => {
      const person = { displayName: "Pat", phone: "", updatedAt: "2026-01-01T00:00:00.000Z" };
      apiMock.listAudit.mockResolvedValue({
        ok: true,
        entries: [
          {
            auditId: "a1",
            actorUserId: "user-1",
            action: "create",
            timestamp: "2026-01-01T12:00:00.000Z",
            after: person
          },
          {
            auditId: "a2",
            actorUserId: "user-1",
            action: "update",
            timestamp: "2026-01-02T12:00:00.000Z",
            before: person,
            after: { ...person, displayName: "Patricia", updatedAt: "2026-01-02T12:00:00.000Z" }
          }
        ]
      } as any);
      renderApp("/audit?entityType=User&entityId=presenter-1");
      // Newest first, naming only what changed.
      fireEvent.click((await screen.findAllByRole("button", { name: /^Details of/ }))[0]!);

      const dialog = within(await screen.findByRole("dialog", { name: "Update" }));
      expect(dialog.getByRole("cell", { name: "Patricia" })).toBeInTheDocument();
      expect(dialog.queryByRole("cell", { name: "Phone" })).not.toBeInTheDocument();
      expect(dialog.getByRole("button", { name: "Newer" })).toBeDisabled();

      fireEvent.click(dialog.getByRole("button", { name: "Older" }));
      expect(await screen.findByRole("dialog", { name: "Create" })).toBeInTheDocument();

      fireEvent.keyDown(document, { key: "ArrowLeft" });
      expect(await screen.findByRole("dialog", { name: "Update" })).toBeInTheDocument();
    });

    it("looks up a record by ID", async () => {
      renderApp("/audit");
      await heading("Audit Log");
      type("Entity type", "Task");
      type("Entity ID", "task-1");
      await press("Load Audit");

      expect(await screen.findByText("No history for this record.")).toBeInTheDocument();
      expect(apiMock.listAudit).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: "Task", entityId: "task-1" })
      );
    });
  });
});
