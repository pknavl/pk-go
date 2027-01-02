import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import apiMock from "./support/apiMock";
import { grant, heading, renderApp, resetMocks, signInAs } from "./support/render";

const proposal = (id: string, changes: object = {}) => ({
  proposalId: id,
  userId: "user-7",
  name: "Pat Proposer",
  email: "pat@example.org",
  phone: "828-555-0123",
  title: "Twenty kinds of moss",
  takeaway: "Moss is everywhere.",
  imagesDeadline: "yes",
  rehearsals: "might_skip",
  heardFrom: "other",
  heardFromOther: "A poster",
  status: "new",
  handledBy: [],
  taskId: "task-9",
  submittedAt: "2026-03-01T15:00:00.000Z",
  updatedAt: "2026-03-01T15:00:00.000Z",
  contact: { userId: "user-7", displayName: "Pat P", status: "contact" },
  ...changes
});

const proposals = [
  proposal("p-1"),
  proposal("p-2", {
    name: "Avery Author",
    title: "Building bridges",
    status: "accepted",
    handledBy: [{ userId: "user-1", displayName: "Alex Organizer" }],
    submittedAt: "2026-04-01T15:00:00.000Z"
  })
];

const rowTitles = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell")[0]?.textContent);

describe("proposals", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("organizer")]);
    apiMock.listProposals.mockResolvedValue({ ok: true, proposals } as never);
    apiMock.getProposal.mockResolvedValue({
      ok: true,
      proposal: proposals[0],
      history: [{ at: "2026-03-02T15:00:00.000Z", by: "Sam Second", tookItOn: true }]
    } as never);
    apiMock.listUsers.mockResolvedValue({
      ok: true,
      users: [{ userId: "user-1", displayName: "Alex Organizer", status: "active" }],
      organizerIds: ["user-1"]
    } as never);
  });

  it("lists the newest first, and sorts and filters", async () => {
    renderApp("/proposals");

    await heading("Proposals");
    await screen.findByRole("table");
    expect(rowTitles()).toEqual(["Building bridges", "Twenty kinds of moss"]);

    fireEvent.click(screen.getByRole("button", { name: "From" }));
    expect(rowTitles()).toEqual(["Building bridges", "Twenty kinds of moss"]);
    fireEvent.click(screen.getByRole("button", { name: "From" }));
    expect(rowTitles()).toEqual(["Twenty kinds of moss", "Building bridges"]);

    fireEvent.change(screen.getByLabelText("Handled by"), { target: { value: "nobody" } });
    expect(rowTitles()).toEqual(["Twenty kinds of moss"]);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "declined" } });
    expect(screen.getByText("No proposals match.")).toBeInTheDocument();
  });

  it("shows the answers and who has it, and changes both", async () => {
    renderApp("/proposals/p-1");

    expect(await screen.findByText("Moss is everywhere.")).toBeInTheDocument();
    expect(screen.getByText("Other: A poster")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pat P" })).toHaveAttribute("href", "/contacts/user-7");
    expect(screen.getByText("Sam Second took it on")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "in_conversation" } });
    await waitFor(() =>
      expect(apiMock.updateProposal).toHaveBeenCalledWith(
        expect.objectContaining({ proposalId: "p-1", body: { status: "in_conversation" } })
      )
    );

    const who = screen.getByLabelText("Handled by");
    await within(who).findByRole("option", { name: "Alex Organizer" });
    await waitFor(() => expect(who).toBeEnabled());
    fireEvent.change(who, { target: { value: "user-1" } });
    await waitFor(() =>
      expect(apiMock.patchTask).toHaveBeenCalledWith(
        expect.objectContaining({
          taskId: "task-9",
          body: { assigneeIds: ["user-1"], assignmentMode: "assigned" }
        })
      )
    );
  });

  it("lists a person's proposals on their page", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: { userId: "user-7", displayName: "Pat P", status: "contact" },
      grants: [],
      history: []
    } as never);
    renderApp("/contacts/user-7");

    expect(await screen.findByRole("link", { name: "Twenty kinds of moss" })).toHaveAttribute(
      "href",
      "/proposals/p-1"
    );
    expect(apiMock.listProposals).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-7" })
    );
  });

  it("closes the website form after asking, and says why it is closed", async () => {
    renderApp("/proposals");

    fireEvent.click(await screen.findByRole("button", { name: "Close submissions" }));
    const dialog = await screen.findByRole("dialog", { name: "Close submissions?" });
    apiMock.getProposalIntake.mockResolvedValue({
      ok: true,
      intake: { open: false, reason: "hourly_limit", changedAt: "2026-03-01T15:00:00.000Z" }
    } as never);
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));

    expect(await screen.findByText(/Closed automatically .* hourly limit/)).toBeInTheDocument();
    expect(apiMock.setProposalIntake).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: false })
    );
    fireEvent.click(screen.getByRole("button", { name: "Reopen submissions" }));
    await waitFor(() =>
      expect(apiMock.setProposalIntake).toHaveBeenLastCalledWith(
        expect.objectContaining({ open: true })
      )
    );
  });

  it("lets the review task be ticked off by hand", async () => {
    apiMock.listEventTasks.mockResolvedValue({
      ok: true,
      tasks: [
        {
          taskId: "task-9",
          eventId: "general",
          title: "Review proposal: Moss",
          assigneeIds: ["user-1"],
          eligibleRoles: ["organizer"],
          assignmentMode: "claimable",
          status: "open",
          action: {
            type: "review_proposal",
            label: "Review proposal",
            href: "/proposals/p-1",
            performedBy: "organizer",
            completesWhen: "it is ticked off",
            tickable: true
          }
        }
      ]
    } as never);
    renderApp("/tasks");

    fireEvent.click((await screen.findAllByRole("button", { name: "Complete" }))[0]!);

    await waitFor(() => expect(apiMock.completeTask).toHaveBeenCalled());
  });

  it("is kept from anyone but organizers", async () => {
    await signInAs([grant("presenter")]);
    renderApp("/proposals");

    await heading(/Welcome/);
    expect(apiMock.listProposals).not.toHaveBeenCalled();
  });
});
