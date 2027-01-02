import "./support/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, onTestFinished } from "vitest";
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

  it("links a contact's address, and copies their details", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    onTestFinished(() => void vi.unstubAllGlobals());
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: {
        userId: "user-7",
        displayName: "Robin Returning",
        email: "robin@example.org",
        phone: "8285550100",
        status: "contact"
      },
      grants: [],
      history: []
    } as never);
    renderApp("/contacts/user-7");

    expect(await screen.findByRole("link", { name: "robin@example.org" })).toHaveAttribute(
      "href",
      "mailto:robin@example.org"
    );
    await press("Copy name");
    await press("Copy email");
    await press("Copy phone");

    expect(writeText.mock.calls).toEqual([
      ["Robin Returning"],
      ["robin@example.org"],
      ["828-555-0100"]
    ]);
  });

  it("asks before an added address sends a confirmed presenter their invitation", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: { userId: "user-7", displayName: "Robin Returning", status: "contact" },
      grants: [],
      history: entry("Robin", "confirmed").history
    } as never);
    renderApp("/contacts/user-7");

    await press("Edit");
    const form = await screen.findByRole("dialog", { name: "Edit Robin Returning" });
    fireEvent.change(within(form).getByLabelText("Email"), {
      target: { value: "robin@example.org" }
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));

    const asked = await screen.findByRole("dialog", { name: "Invite Robin Returning?" });
    fireEvent.click(within(asked).getByRole("button", { name: "Cancel" }));
    expect(apiMock.updateUser).not.toHaveBeenCalled();

    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await press("Save and Send Invitation");

    await waitFor(() => expect(apiMock.updateUser).toHaveBeenCalledTimes(1));
    expect(apiMock.updateUser.mock.calls[0]).toEqual([
      expect.objectContaining({ body: { email: "robin@example.org", sendInvitation: true } })
    ]);
  });

  it("can save a confirmed presenter's address without sending anything", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: { userId: "user-7", displayName: "Robin Returning", status: "contact" },
      grants: [],
      history: entry("Robin", "confirmed").history
    } as never);
    renderApp("/contacts/user-7");

    await press("Edit");
    const form = await screen.findByRole("dialog", { name: "Edit Robin Returning" });
    fireEvent.change(within(form).getByLabelText("Email"), {
      target: { value: "robin@example.org" }
    });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));

    await press("Save Without Sending");

    await waitFor(() => expect(apiMock.updateUser).toHaveBeenCalledTimes(1));
    expect(apiMock.updateUser.mock.calls[0]).toEqual([
      expect.objectContaining({ body: { email: "robin@example.org" } })
    ]);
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

  it("narrows the list to people with no history", async () => {
    apiMock.listContacts.mockResolvedValue({
      ok: true,
      contacts: [
        entry("Pat Presented", "presented"),
        { ...entry("Nia New"), phone: "+18285550123" }
      ]
    } as never);
    renderApp("/contacts");

    expect(await screen.findByText("828-555-0123")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("History"), { target: { value: "none" } });
    expect(screen.queryByText("Pat Presented")).not.toBeInTheDocument();
    expect(screen.getByText("Nia New")).toBeInTheDocument();
  });

  it("lets an organizer edit a contact, sending only what changed", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: {
        userId: "user-7",
        displayName: "Robin Returning",
        email: "robin@example.org",
        pronouns: "they/them",
        photoUrl: "https://example.org/small.png",
        status: "contact"
      },
      grants: [],
      history: []
    } as never);
    renderApp("/contacts/user-7");

    expect(await screen.findByText("Contact with no PK GO account")).toBeInTheDocument();
    expect(screen.queryByText(/Phone:/)).not.toBeInTheDocument();
    expect(screen.getByText("Not yet associated with any events")).toBeInTheDocument();
    expect(screen.queryByText("No bio.")).not.toBeInTheDocument();
    await press("Edit");
    const dialog = await screen.findByRole("dialog", { name: "Edit Robin Returning" });
    // A contact's address is only something on record.
    expect(within(dialog).queryByText(/sign in with/)).not.toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("Email"), {
      target: { value: "robin@new.example.org" }
    });
    fireEvent.change(within(dialog).getByLabelText("Pronouns"), { target: { value: "" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(apiMock.updateUser).toHaveBeenCalled());
    expect(apiMock.updateUser.mock.calls[0]).toEqual([
      expect.objectContaining({ body: { email: "robin@new.example.org", pronouns: "" } })
    ]);
  });
});

describe("someone's photo", () => {
  it("lets an organizer remove it and bring an earlier one back", async () => {
    apiMock.getUser.mockResolvedValue({
      ok: true,
      user: {
        userId: "user-7",
        displayName: "Robin Returning",
        photoUrl: "https://example.org/now.jpg",
        status: "contact"
      },
      grants: [],
      history: [],
      photos: ["https://example.org/before.jpg"]
    } as never);
    renderApp("/contacts/user-7");

    await press("Robin Returning's photo");
    const dialog = await screen.findByRole("dialog", { name: "Robin Returning" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Use earlier photo 1" }));

    await waitFor(() => expect(apiMock.updateUser).toHaveBeenCalled());
    expect(apiMock.updateUser.mock.calls.at(-1)).toEqual([
      expect.objectContaining({ body: { photoUrl: "https://example.org/before.jpg" } })
    ]);
  });
});
