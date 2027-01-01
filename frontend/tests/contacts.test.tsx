import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import apiMock from "./support/apiMock";
import { grant, renderApp, resetMocks, signInAs } from "./support/render";

const press = async (name: string | RegExp, role = "button") =>
  fireEvent.click(await screen.findByRole(role, { name }));

const entry = (name: string, outcome?: string) => ({
  userId: name,
  name,
  status: "contact",
  history: outcome
    ? [41, 42].map((volume) => ({
        eventId: `event-${volume}`,
        eventName: `Vol. ${volume}`,
        eventDate: `20${volume}-05-01`,
        outcome
      }))
    : []
});

describe("contacts", () => {
  beforeEach(async () => {
    resetMocks();
    await signInAs([grant("admin")]);
    apiMock.listContacts.mockResolvedValue({
      ok: true,
      contacts: [entry("Pat Presented", "presented"), entry("Ira Invited", "invited")]
    } as never);
  });

  it("sums up a long history, and offers nothing that would lose a presenter", async () => {
    renderApp("/contacts");

    expect(await screen.findByText("Presented 2 times, latest Vol. 42")).toBeInTheDocument();
    expect(screen.getByText("Invited to Vol. 42, and 1 more")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Actions for Pat Presented" })
    ).not.toBeInTheDocument();
  });

  it("deletes someone who never presented, after asking", async () => {
    renderApp("/contacts");

    await press("Actions for Ira Invited");
    await press("Delete", "menuitem");
    const dialog = await screen.findByRole("dialog", { name: "Delete Ira Invited?" });
    expect(apiMock.deleteUser).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Permanently" }));

    await waitFor(() =>
      expect(apiMock.deleteUser).toHaveBeenCalledWith(
        expect.objectContaining({ userId: "Ira Invited" })
      )
    );
  });

  it("shows a contact's history, and invites them without offering grants", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: {
        userId: "user-7",
        displayName: "Robin Returning",
        email: "robin@example.org",
        status: "contact"
      },
      grants: [],
      history: entry("Robin", "presented").history
    } as never);
    renderApp("/contacts/user-7");

    expect(await screen.findByRole("link", { name: "Presented at Vol. 42" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All contacts" })).toHaveAttribute("href", "/contacts");
    expect(screen.queryByText("Grants")).not.toBeInTheDocument();
    await press("Invite to PK GO");

    await waitFor(() => expect(apiMock.inviteUser).toHaveBeenCalled());
  });

  it("asks for an address when inviting someone who has none", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: { userId: "user-7", displayName: "Robin Returning", status: "contact" },
      grants: [],
      history: []
    } as never);
    renderApp("/contacts/user-7");

    await press("Invite to PK GO");
    const dialog = await screen.findByRole("dialog", { name: "Invite Robin Returning to PK GO" });
    fireEvent.change(within(dialog).getByLabelText("Email"), {
      target: { value: "robin@example.org" }
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Send Invitation" }));

    await waitFor(() => expect(apiMock.inviteUser).toHaveBeenCalled());
    expect(apiMock.changeUserEmail).toHaveBeenCalledWith(
      expect.objectContaining({ email: "robin@example.org" })
    );
  });
});
